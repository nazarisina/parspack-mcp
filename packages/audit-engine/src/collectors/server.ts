/** Cloud Server collector: 5 paged lists + 1 action list per stopped VM. */
import { isObj } from "@parspack/core";
import { toFact, probeFailed, notePartial, type Collector } from "./common.js";
import { normalizeFirewall, normalizeReservedIp, normalizeSnapshot, normalizeSshKey, normalizeVm, stoppedSince, text } from "./normalize.js";
import { resourceKey } from "../inventory/model.js";

export const serverCollector: Collector = {
  product: "server",
  probe: "server_list_all_vms",
  plan: [
    { operation: "server_list_all_vms", per: "account (paged)" },
    { operation: "server_list_of_all_firewalls_for_a_user", per: "account (paged)" },
    { operation: "server_list_all_ssh_keys", per: "account (paged)" },
    { operation: "server_list_all_snapshots", per: "account (paged)" },
    { operation: "server_list_reserved_ips", per: "account (paged)" },
    { operation: "server_list_vm_actions", per: "1 per stopped VM" },
  ],
  async collect(client, inv) {
    const vms = await client.list("server_list_all_vms");
    if (probeFailed(inv, "server", vms)) return;
    notePartial(inv, "server", vms);

    const lists = Promise.all([
      client.list("server_list_of_all_firewalls_for_a_user"),
      client.list("server_list_all_ssh_keys"),
      client.list("server_list_all_snapshots"),
      client.list("server_list_reserved_ips"),
    ]);
    const vmsDone = Promise.all(
      vms.value.filter(isObj).map(async (raw) => {
        const id = text(raw.id);
        if (!id) return;
        const data = normalizeVm(raw);
        if (data.status === "stopped") {
          const actions = await client.get("server_list_vm_actions", { id, per_page: 50 }, resourceKey("server.vm", id));
          data.stoppedSince = toFact(inv, "server", actions, (v) => stoppedSince(Array.isArray(v) ? v : []));
        }
        inv.add({ kind: "server.vm", id, name: text(raw.name) ?? id, data });
      }),
    );
    // One Promise.all over both, so a safety abort in either is never an unhandled rejection.
    const [[firewalls, keys, snapshots, reserved]] = await Promise.all([lists, vmsDone]);

    if (firewalls.ok) {
      notePartial(inv, "server", firewalls);
      for (const raw of firewalls.value.filter(isObj)) {
        const id = text(raw.id);
        if (id) inv.add({ kind: "server.firewall", id, name: text(raw.name) ?? id, data: normalizeFirewall(raw) });
      }
    } else inv.gap("server", firewalls.gap);

    if (keys.ok) {
      notePartial(inv, "server", keys);
      for (const raw of keys.value.filter(isObj)) {
        const data = normalizeSshKey(raw);
        const id = data.fingerprint ?? text(raw.id);
        if (id) inv.add({ kind: "server.ssh_key", id, name: text(raw.name) ?? id, data });
      }
    } else inv.gap("server", keys.gap);

    if (snapshots.ok) {
      notePartial(inv, "server", snapshots);
      for (const raw of snapshots.value.filter(isObj)) {
        const id = text(raw.id);
        if (id) inv.add({ kind: "server.snapshot", id, name: text(raw.name) ?? id, data: normalizeSnapshot(raw) });
      }
    } else inv.gap("server", snapshots.gap);

    if (reserved.ok) {
      notePartial(inv, "server", reserved);
      for (const raw of reserved.value.filter(isObj)) {
        const data = normalizeReservedIp(raw);
        if (data.ip) inv.add({ kind: "server.reserved_ip", id: data.ip, name: data.ip, data });
      }
    } else inv.gap("server", reserved.gap);
  },
};
