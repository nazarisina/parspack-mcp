/** parspack server …: VMs, images, sizes, regions, firewalls, SSH keys, actions. */
import { callRisk, operationsByName, resolveFirewall, resolveSshKey, resolveVm, vmNameById, waitForAction } from "@parspack/core";
import type { Command } from "commander";
import { apiError, EXIT, usageError } from "../errors.js";
import { sizeQuote, vmActionQuote } from "../quotes.js";
import { Stop, unwrap, type Runtime } from "../runtime.js";
import { FIREWALL_COLUMNS, IMAGE_COLUMNS, REGION_COLUMNS, SIZE_COLUMNS, SSH_KEY_COLUMNS, VM_COLUMNS } from "../views.js";
import { action, choiceOption, collect, group, int, readText, sub, type CliContext } from "./common.js";
import { waitForVmAction } from "./generic.js";

const isObj = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Name to type for a destructive VM action: the VM name when it can be read, else the id. */
async function vmTarget(rt: Runtime, vm: { id: string; label: string; lookedUp: boolean }, destructive: boolean): Promise<string> {
  if (vm.lookedUp || !destructive || rt.dryRun || !rt.interactive || (rt.opts.yes && rt.allowDestructive)) return vm.label;
  return (await vmNameById(rt.ctx, vm.id)) ?? vm.id;
}

function waitSeconds(opts: Record<string, any>): number {
  return int(opts.waitTimeout ?? 600, "--wait-timeout", { min: 1, max: 3600 });
}

/** Run a VM action (power, reboot, rebuild, resize, snapshot) and optionally wait for it. */
async function vmAction(rt: Runtime, input: string, type: string, extra: Record<string, unknown>, opts: Record<string, any>): Promise<void> {
  const vm = await rt.resolve(resolveVm, input);
  const args = { id: vm.id, type, ...extra };
  const risk = callRisk(rt.op("server_initiate_a_vm_action"), args);
  const target = await vmTarget(rt, vm, risk.destructive);
  const res = await rt.run("server_initiate_a_vm_action", args, { target, targetKind: "VM", quote: vmActionQuote });
  if (!res) return;
  const actionId = isObj(res.data) && isObj(res.data.action) ? res.data.action.id : undefined;
  if (!rt.opts.wait) {
    rt.printWrite(`${type} started on VM ${target}${actionId !== undefined ? ` (action ${actionId}; follow it with: parspack server action wait ${actionId} --vm ${vm.id})` : ""}`, res);
    return;
  }
  const waited = await waitForVmAction(rt, vm.id, res.data, waitSeconds(opts));
  if (!waited) return;
  if (rt.format === "table" && !rt.opts.query) {
    const ok = waited.outcome === "completed";
    rt.io.stdout.write(`${ok ? rt.colors.green("✓") : rt.colors.red("✗")} ${type} on VM ${target}: ${waited.outcome} after ${waited.waited_seconds}s\n`);
  } else rt.print(waited);
  if (waited.outcome !== "completed") throw new Stop(EXIT.API);
}

/** Wait until a new VM is active (create has no action id in its response). */
async function waitForVmActive(rt: Runtime, id: string, timeoutSeconds: number): Promise<Record<string, any>> {
  const now = rt.io.now ?? Date.now;
  const sleep = rt.io.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const started = now();
  let last: Record<string, any> = {};
  for (;;) {
    const body = await rt.read("server_retrieve_an_existing_vm", { id });
    last = (unwrap(body) as Record<string, any>) ?? {};
    const status = String(last.status ?? "");
    rt.info(rt.colors.dim(`  ${status || "pending"} (${Math.round((now() - started) / 1000)}s)`));
    if (status === "active") return last;
    if (["errored", "error", "failed"].includes(status)) throw apiError(`VM ${id} ended in status "${status}".`);
    if (now() - started > timeoutSeconds * 1000) {
      throw apiError(`VM ${id} is still "${status}" after ${timeoutSeconds}s.`, `Check later with: parspack server vm show ${id}`);
    }
    await sleep(5000);
  }
}

/** "tcp:22", "tcp:443:0.0.0.0/0,::/0", "icmp" -> firewall rule. */
export function parseFirewallRule(spec: string, direction: "inbound" | "outbound"): Record<string, unknown> {
  const [protocol, port, addresses] = spec.split(":").length > 3 ? [spec.split(":")[0], spec.split(":")[1], spec.split(":").slice(2).join(":")] : spec.split(":");
  const proto = String(protocol ?? "").toLowerCase();
  if (!["tcp", "udp", "icmp"].includes(proto)) throw usageError(`Invalid rule "${spec}": protocol must be tcp, udp or icmp (e.g. tcp:22 or tcp:443:0.0.0.0/0).`);
  const list = (addresses ? addresses.split(",") : ["0.0.0.0/0", "::/0"]).map((a) => a.trim()).filter(Boolean);
  const rule: Record<string, unknown> = { protocol: proto, [direction === "inbound" ? "sources" : "destinations"]: { addresses: list } };
  if (port && port !== "all" && port !== "*") {
    if (!/^\d+(-\d+)?$/.test(port)) throw usageError(`Invalid port in "${spec}".`);
    rule.ports = /^\d+$/.test(port) ? Number(port) : port;
  }
  return rule;
}

export function registerServer(cli: CliContext, program: Command): void {
  const server = group(cli, program, "server", "Cloud Server: VMs, images, sizes, regions, firewalls, SSH keys, actions");

  // ------------------------------------------------------------------ vm
  const vm = group(cli, server, "vm", "Virtual machines (look up by name, id or IP)");
  sub(cli, vm, "list", "List VMs", ["parspack server vm list", "parspack server vm list --all -o json --query '[*].{name: name, ip: networks.v4[0].ip_address}'"])
    .option("--name <text>", "only VMs whose name contains this text")
    .option("--status <status>", "only VMs with this status (active, off, …)")
    .action(
      action(cli, async (rt, _a, opts) => {
        let { items } = await rt.list("server_list_all_vms", { per_page: 100 });
        if (opts.name) items = items.filter((v: any) => String(v?.name ?? "").toLowerCase().includes(String(opts.name).toLowerCase()));
        if (opts.status) items = items.filter((v: any) => String(v?.status ?? "") === opts.status);
        rt.print(items, { columns: VM_COLUMNS, emptyText: "No VMs." });
      }),
    );
  sub(cli, vm, "show <vm>", "Show one VM (by name, id or IP)", ["parspack server vm show web-1", "parspack server vm show 192.0.2.10 -o yaml"]).action(
    action(cli, async (rt, [input]) => {
      const found = await rt.resolve(resolveVm, input);
      const body = await rt.execute("server_retrieve_an_existing_vm", { id: found.id });
      if (body.dryRun) return rt.printDryRun([body.dryRun]);
      rt.print(unwrap(body.data));
    }),
  );
  sub(cli, vm, "create <name>", "Create a VM (billable: shows the size price and asks first)", [
    "parspack server vm create web-1 --region tehran11 --size s-1vcpu-1gb --image ubuntu24-cloudinit-qcow2 --ssh-key laptop --wait",
    "parspack server vm create web-2 --region tehran11 --size s-1vcpu-1gb --image ubuntu24-cloudinit-qcow2 --dry-run",
  ])
    .requiredOption("--region <slug>", "region slug (see `parspack server region list`)")
    .requiredOption("--size <slug>", "size slug (see `parspack server size list`)")
    .requiredOption("--image <id|slug>", "image id or slug (see `parspack server image list`)")
    .option("--ssh-key <key>", "SSH key name, id or fingerprint (repeatable)", collect, [])
    .option("--backups", "enable automated backups (billable)")
    .option("--ipv6", "enable IPv6")
    .option("--vpc <uuid>", "VPC uuid")
    .option("--user-data <text|@file>", "cloud-init user data")
    .option("--wait-timeout <seconds>", "with --wait: give up after this long", "600")
    .action(
      action(cli, async (rt, [name], opts) => {
        const keys: string[] = [];
        for (const k of opts.sshKey as string[]) keys.push((await rt.resolve(resolveSshKey, k)).id);
        const args: Record<string, unknown> = {
          name,
          region: opts.region,
          size: opts.size,
          image: /^\d+$/.test(opts.image) ? Number(opts.image) : opts.image,
          ...(keys.length > 0 ? { ssh_keys: keys.map((k) => (/^\d+$/.test(k) ? Number(k) : k)) } : {}),
          ...(opts.backups ? { backups: true } : {}),
          ...(opts.ipv6 ? { ipv6: true } : {}),
          ...(opts.vpc ? { vpc_uuid: opts.vpc } : {}),
          ...(opts.userData ? { user_data: await readText(rt.io, opts.userData, "--user-data") } : {}),
        };
        const res = await rt.run("server_create_a_new_vm", args, { target: name, targetKind: "VM", quote: sizeQuote });
        if (!res) return;
        const created = unwrap(res.data) as Record<string, any>;
        if (rt.opts.wait && created?.id !== undefined) {
          rt.info(rt.colors.dim(`Waiting for VM ${created.id} to become active…`));
          const active = await waitForVmActive(rt, String(created.id), waitSeconds(opts));
          rt.printWrite(`VM ${name} (${created.id}) is ${active.status ?? "created"}`, { data: { vm: active }, status: res.status });
          return;
        }
        rt.printWrite(`VM ${name} created${created?.id !== undefined ? ` (id ${created.id})` : ""}`, res);
      }),
    );
  sub(cli, vm, "delete <vm>", "Delete a VM (destructive: type the VM name to confirm)", [
    "parspack server vm delete web-1",
    "parspack server vm delete 63e1-971a-654f-6bac --yes --allow-destructive",
  ]).action(
    action(cli, async (rt, [input]) => {
      const found = await rt.resolve(resolveVm, input);
      const target = await vmTarget(rt, found, true);
      const res = await rt.run("server_destroy_an_existing_vm", { id: found.id }, { target, targetKind: "VM" });
      if (res) rt.printWrite(`VM ${target} deleted`, res);
    }),
  );
  const simple: [string, string, string, boolean][] = [
    ["power-on", "power_on", "Power a VM on", false],
    ["power-off", "power_off", "Power a VM off (destructive: hard power-off)", true],
    ["reboot", "reboot", "Reboot a VM", false],
  ];
  for (const [cmdName, type, description, destructive] of simple) {
    sub(cli, vm, `${cmdName} <vm>`, description, [`parspack server vm ${cmdName} web-1 --wait`, ...(destructive ? [`parspack server vm ${cmdName} web-1 --yes --allow-destructive`] : [])])
      .option("--wait-timeout <seconds>", "with --wait: give up after this long", "600")
      .action(action(cli, async (rt, [input], opts) => vmAction(rt, input, type, {}, opts)));
  }
  sub(cli, vm, "rebuild <vm>", "Rebuild a VM from an image (destructive: wipes the disk)", ["parspack server vm rebuild web-1 --image ubuntu24-cloudinit-qcow2 --wait"])
    .requiredOption("--image <id|slug>", "image to rebuild from")
    .option("--wait-timeout <seconds>", "with --wait: give up after this long", "600")
    .action(action(cli, async (rt, [input], opts) => vmAction(rt, input, "rebuild", { image: /^\d+$/.test(opts.image) ? Number(opts.image) : opts.image }, opts)));
  sub(cli, vm, "resize <vm>", "Resize a VM to another size (billable: shows the new size price)", ["parspack server vm resize web-1 --size s-2vcpu-4gb --disk --wait"])
    .requiredOption("--size <slug>", "new size slug")
    .option("--disk", "also grow the disk (cannot be undone)")
    .option("--wait-timeout <seconds>", "with --wait: give up after this long", "600")
    .action(action(cli, async (rt, [input], opts) => vmAction(rt, input, "resize", { size: opts.size, disk: Boolean(opts.disk) }, opts)));
  sub(cli, vm, "snapshot <vm>", "Take a snapshot of a VM (billable: snapshots are stored for a fee)", ["parspack server vm snapshot web-1 --name before-upgrade --wait"])
    .requiredOption("--name <name>", "snapshot name")
    .option("--wait-timeout <seconds>", "with --wait: give up after this long", "600")
    .action(action(cli, async (rt, [input], opts) => vmAction(rt, input, "snapshot", { name: opts.name }, opts)));

  // ------------------------------------------------------- catalog lists
  sub(cli, group(cli, server, "image", "OS and application images"), "list", "List images", ["parspack server image list --type distribution"])
    .addOption(choiceOption("--type <type>", "only this image type", ["distribution", "application"]))
    .action(
      action(cli, async (rt, _a, opts) => {
        const { items } = await rt.list("server_list_all_images", { per_page: 100, ...(opts.type ? { type: opts.type } : {}) });
        rt.print(items, { columns: IMAGE_COLUMNS });
      }),
    );
  sub(cli, group(cli, server, "size", "VM sizes (plans) with prices"), "list", "List VM sizes and prices", ["parspack server size list", "parspack server size list -o json --query '[?vcpus>=`2`].slug'"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("server_list_all_vm_sizes", { per_page: 100 });
      rt.print(items, { columns: SIZE_COLUMNS });
    }),
  );
  sub(cli, group(cli, server, "region", "Data-center regions"), "list", "List regions", ["parspack server region list"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("server_list_all_data_center_regions", { per_page: 100 });
      rt.print(items, { columns: REGION_COLUMNS });
    }),
  );

  // ------------------------------------------------------------ firewall
  const fw = group(cli, server, "firewall", "Cloud firewalls (look up by name or id)");
  sub(cli, fw, "list", "List firewalls", ["parspack server firewall list"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("server_list_of_all_firewalls_for_a_user", { per_page: 100 });
      rt.print(items, { columns: FIREWALL_COLUMNS });
    }),
  );
  sub(cli, fw, "show <firewall>", "Show a firewall with its rules", ["parspack server firewall show web"]).action(
    action(cli, async (rt, [input]) => {
      const found = await rt.resolve(resolveFirewall, input);
      const res = await rt.run("server_retrieve_an_existing_firewall", { firewall_id: Number(found.id) });
      if (res) rt.print(unwrap(res.data));
    }),
  );
  sub(cli, fw, "create <name>", "Create a firewall: --allow for inbound rules, --allow-out for outbound (proto:port[:cidr,cidr])", [
    "parspack server firewall create web --allow tcp:22:203.0.113.0/24 --allow tcp:80 --allow tcp:443 --vm web-1",
    "parspack server firewall create ping-only --allow icmp",
  ])
    .option("--allow <rule>", "inbound rule proto:port[:sources] (repeatable); sources default to everywhere", collect, [])
    .option("--allow-out <rule>", "outbound rule proto:port[:destinations] (repeatable)", collect, [])
    .option("--vm <vm>", "attach this VM (name, id or IP; repeatable)", collect, [])
    .action(
      action(cli, async (rt, [name], opts) => {
        const inbound = (opts.allow as string[]).map((r) => parseFirewallRule(r, "inbound"));
        const outbound = (opts.allowOut as string[]).map((r) => parseFirewallRule(r, "outbound"));
        if (inbound.length === 0 && outbound.length === 0) throw usageError("Pass at least one --allow or --allow-out rule.");
        const vmIds: string[] = [];
        for (const v of opts.vm as string[]) vmIds.push((await rt.resolve(resolveVm, v)).id);
        const res = await rt.run("server_create_a_new_firewall", {
          name,
          ...(inbound.length > 0 ? { inbound_rules: inbound } : {}),
          ...(outbound.length > 0 ? { outbound_rules: outbound } : {}),
          ...(vmIds.length > 0 ? { vm_ids: vmIds } : {}),
        });
        if (res) rt.printWrite(`Firewall ${name} created`, res);
      }),
    );
  sub(cli, fw, "delete <firewall>", "Delete a firewall (destructive)", ["parspack server firewall delete web"]).action(
    action(cli, async (rt, [input]) => {
      const found = await rt.resolve(resolveFirewall, input);
      const res = await rt.run("server_delete_a_firewall", { firewall_id: Number(found.id) }, { target: found.label, targetKind: "firewall" });
      if (res) rt.printWrite(`Firewall ${found.label} deleted`, res);
    }),
  );
  for (const [cmdName, op, verb, destructive] of [
    ["add-vm", "server_add_vms_to_a_firewall", "attached to", false],
    ["remove-vm", "server_remove_vms_from_a_firewall", "detached from", true],
  ] as const) {
    sub(cli, fw, `${cmdName} <firewall> <vms...>`, `${destructive ? "Detach VMs from" : "Attach VMs to"} a firewall${destructive ? " (destructive: opens their traffic)" : ""}`, [
      `parspack server firewall ${cmdName} web web-1 web-2`,
    ]).action(
      action(cli, async (rt, [input, vms]) => {
        const found = await rt.resolve(resolveFirewall, input);
        const ids: string[] = [];
        for (const v of vms as string[]) ids.push((await rt.resolve(resolveVm, v)).id);
        const res = await rt.run(op, { firewall_id: Number(found.id), vm_ids: ids }, { target: found.label, targetKind: "firewall" });
        if (res) rt.printWrite(`${ids.length} VM(s) ${verb} firewall ${found.label}`, res);
      }),
    );
  }

  // ------------------------------------------------------------- ssh-key
  const keys = group(cli, server, "ssh-key", "SSH keys of the account");
  sub(cli, keys, "list", "List SSH keys", ["parspack server ssh-key list"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("server_list_all_ssh_keys", { per_page: 100 });
      rt.print(items, { columns: SSH_KEY_COLUMNS });
    }),
  );
  sub(cli, keys, "add <name>", "Upload a public key", ['parspack server ssh-key add laptop --public-key @~/.ssh/id_ed25519.pub', 'parspack server ssh-key add ci --public-key "ssh-ed25519 AAAA… ci"'])
    .requiredOption("--public-key <key|@file>", "the public key, or @path to read it from a file")
    .action(
      action(cli, async (rt, [name], opts) => {
        const spec = String(opts.publicKey).replace(/^@~(?=[/\\])/, `@${rt.io.homedir}`);
        const publicKey = await readText(rt.io, spec, "--public-key");
        if (!/^(ssh-|ecdsa-|sk-)/.test(publicKey)) throw usageError("--public-key does not look like an OpenSSH public key (ssh-ed25519 / ssh-rsa / ecdsa-…).");
        const res = await rt.run("server_create_ssh_key", { name, public_key: publicKey });
        if (res) rt.printWrite(`SSH key ${name} added`, res);
      }),
    );
  sub(cli, keys, "remove <key>", "Delete an SSH key (by name, id or fingerprint; destructive)", ["parspack server ssh-key remove old-laptop"]).action(
    action(cli, async (rt, [input]) => {
      const found = await rt.resolve(resolveSshKey, input);
      const res = await rt.run("server_delete_ssh_key", { idOrFingerPrint: found.id }, { target: found.label, targetKind: "SSH key" });
      if (res) rt.printWrite(`SSH key ${found.label} removed`, res);
    }),
  );

  // -------------------------------------------------------------- action
  const actions = group(cli, server, "action", "Cloud Server actions (power, resize, snapshot, …)");
  sub(cli, actions, "wait <action-id>", "Wait until an action completes or fails", ["parspack server action wait 1009851 --vm web-1", "parspack server action wait 1009851 --wait-timeout 1200"])
    .option("--vm <vm>", "the VM the action belongs to (name, id or IP)")
    .option("--reserved-ip <ip>", "the reserved IP the action belongs to")
    .option("--wait-timeout <seconds>", "give up after this long", "600")
    .option("--interval <seconds>", "seconds between polls", "5")
    .action(
      action(cli, async (rt, [actionId], opts) => {
        const vmId = opts.vm ? (await rt.resolve(resolveVm, opts.vm)).id : undefined;
        if (!operationsByName().has("server_retrieve_an_action")) throw usageError("Action lookups are not available.");
        const result = rt.outcome(
          await waitForAction(rt.ctx, {
            actionId,
            ...(vmId ? { vmId } : {}),
            ...(opts.reservedIp ? { reservedIp: opts.reservedIp } : {}),
            timeoutSeconds: waitSeconds(opts),
            pollIntervalSeconds: int(opts.interval, "--interval", { min: 1, max: 120 }),
            onPoll: (status, waited) => rt.info(rt.colors.dim(`  ${status || "pending"} (${waited}s)`)),
          }),
        );
        if (rt.format === "table" && !rt.opts.query) {
          const ok = result.outcome === "completed";
          rt.io.stdout.write(`${ok ? rt.colors.green("✓") : rt.colors.red("✗")} action ${actionId}: ${result.outcome} (${result.status ?? "unknown"}) after ${result.waited_seconds}s\n`);
        } else rt.print(result);
        if (result.outcome !== "completed") throw new Stop(EXIT.API);
      }),
    );
}
