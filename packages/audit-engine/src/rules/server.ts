/** Cloud Server rules (section 7.1), v0.1 subset. */
import type { FirewallRule, Resource } from "../types.js";
import { daysSince, parseDate, ymd } from "./helpers/dates.js";
import { osEol } from "./helpers/eol.js";
import { coversPort, coversProtocol, isWorld } from "./helpers/net.js";
import { defineRule, fail, pass, skip, type RuleContext } from "./define.js";

const V = "0.1.0";
const UNKNOWN_STOP = "powered off; the API does not report since when";
const FIREWALL_LIST = "server_list_of_all_firewalls_for_a_user";

/** Names of the VMs attached to a firewall (ids when the VM is unknown). */
function attachedVms(fw: Resource<"server.firewall">, ctx: RuleContext): string[] {
  return fw.data.vmIds.map((id) => ctx.inv.get(`server.vm:${id}`)?.name ?? id);
}

const worldInbound = (fw: Resource<"server.firewall">, protocol: "tcp" | "udp"): FirewallRule[] =>
  fw.data.inbound.filter((r) => coversProtocol(r, protocol) && isWorld(r.addresses));

const portsText = (r: FirewallRule): string => (r.ports === "all" ? "all" : r.ports.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(","));

function exposedPortRule(id: string, port: number, title: string, rationale: string, remediation: string) {
  return defineRule({
    id,
    title,
    severity: "high",
    category: "security",
    product: "server",
    resourceKind: "server.firewall",
    tags: ["network"],
    rationale,
    remediation: { text: remediation },
    references: ["https://www.cisa.gov/news-events/news/securing-network-infrastructure-devices"],
    since: V,
    appliesTo: (fw) => fw.data.vmIds.length > 0,
    check(fw, ctx) {
      const hits = worldInbound(fw, "tcp").filter((r) => r.ports !== "all" && coversPort(r, port));
      if (hits.length === 0) return pass();
      const world = [...new Set(hits.flatMap((r) => r.addresses.filter((a) => isWorld([a]))))];
      return fail(`tcp ${port} from ${world.join(", ")}; attached to ${attachedVms(fw, ctx).join(", ")}`, {
        port,
        rulePorts: hits.map(portsText),
        sources: [...new Set(hits.flatMap((r) => r.addresses))],
        attachedVms: attachedVms(fw, ctx),
      });
    },
  });
}

export const SERVER_RULES = [
  defineRule({
    id: "SRV-001",
    title: "VM with a public IP has no firewall attached",
    severity: "high",
    category: "security",
    product: "server",
    resourceKind: "server.vm",
    tags: ["network"],
    rationale:
      "A VM reachable on a public IP without a cloud firewall exposes every listening service to the internet. Host firewalls are often missing or disabled by images and scripts. A cloud firewall is a second, centrally visible layer.",
    remediation: (vm) => ({
      text: `Attach a firewall that allows only the ports the VM serves (operation server_add_vms_to_a_firewall with firewall_id and vm_ids ["${vm.id}"]).`,
    }),
    references: ["https://www.cisa.gov/news-events/news/securing-network-infrastructure-devices"],
    since: V,
    appliesTo: (vm) => vm.data.status !== "archived" && vm.data.publicIps.length > 0,
    check(vm, ctx) {
      if (ctx.inv.listFailed(FIREWALL_LIST)) return skip("the firewall list could not be read");
      if (ctx.inv.firewallsOf(vm.id).length > 0) return pass();
      return fail(`VM has public IP ${vm.data.publicIps.join(", ")} and no firewall`, { publicIps: vm.data.publicIps, status: vm.data.rawStatus });
    },
  }),
  exposedPortRule(
    "SRV-002",
    22,
    "SSH (port 22) is open to the internet",
    "SSH open to the whole internet receives constant password-guessing and exploit traffic. A leaked key or a weak password is then enough to take over the VM. Limiting the source addresses removes almost all of that exposure.",
    "Restrict SSH to office or VPN addresses, or reach the VM through a bastion.",
  ),
  exposedPortRule(
    "SRV-003",
    3389,
    "RDP (port 3389) is open to the internet",
    "RDP exposed to the internet is one of the most common initial access paths for ransomware. It is scanned continuously and has a history of pre-authentication vulnerabilities.",
    "Restrict RDP to known addresses or put it behind a VPN.",
  ),
  defineRule({
    id: "SRV-004",
    title: "Database or cache port open to the internet",
    severity: "critical",
    category: "security",
    product: "server",
    resourceKind: "server.firewall",
    tags: ["network"],
    rationale:
      "Databases, caches and admin services such as MySQL, PostgreSQL, Redis, MongoDB, Elasticsearch, Docker and VNC are not meant to face the internet. Exposed instances are found by scanners within hours and are routinely wiped or ransomed.",
    remediation: { text: "Remove the rule; reach databases over the VPC private network." },
    references: ["https://owasp.org/www-project-top-ten/"],
    since: V,
    appliesTo: (fw) => fw.data.vmIds.length > 0,
    check(fw, ctx) {
      const rules = worldInbound(fw, "tcp").filter((r) => r.ports !== "all");
      const ports = ctx.thresholds.sensitivePorts.filter((p) => rules.some((r) => coversPort(r, p)));
      if (ports.length === 0) return pass();
      const sources = [...new Set(rules.filter((r) => ports.some((p) => coversPort(r, p))).flatMap((r) => r.addresses))];
      return fail(`tcp ${ports.join(", ")} from ${sources.filter((a) => isWorld([a])).join(", ")}; attached to ${attachedVms(fw, ctx).join(", ")}`, {
        ports: ports.map(String),
        sources,
        attachedVms: attachedVms(fw, ctx),
      });
    },
  }),
  defineRule({
    id: "SRV-005",
    title: "Firewall allows all ports from the internet",
    severity: "critical",
    category: "security",
    product: "server",
    resourceKind: "server.firewall",
    tags: ["network"],
    rationale:
      "An inbound rule that allows every port from anywhere makes the firewall a no-op for that protocol. Every service on the attached VMs, including ones started by accident, is reachable from the internet.",
    remediation: { text: "Replace the rule with rules for the specific ports in use." },
    references: ["https://www.cisa.gov/news-events/news/securing-network-infrastructure-devices"],
    since: V,
    appliesTo: (fw) => fw.data.vmIds.length > 0,
    check(fw, ctx) {
      const hits = [...worldInbound(fw, "tcp"), ...worldInbound(fw, "udp")].filter((r) => r.ports === "all");
      if (hits.length === 0) return pass();
      const protocols = [...new Set(hits.map((r) => r.protocol))];
      return fail(`All ${protocols.join(" and ")} ports are open to the internet`, {
        protocols,
        sources: [...new Set(hits.flatMap((r) => r.addresses))],
        attachedVms: attachedVms(fw, ctx),
      });
    },
  }),
  defineRule({
    id: "SRV-006",
    title: "Automated backups are disabled on a running VM",
    severity: "medium",
    category: "reliability",
    product: "server",
    resourceKind: "server.vm",
    tags: ["backup"],
    rationale:
      "Without automated backups a disk failure, a bad deployment or a compromise can lose all data on the VM. Backups taken by the platform are independent of the VM's own state and cost little compared to a rebuild.",
    remediation: (vm) => ({
      text: "Enable automated backups (billable).",
      api: { operation: "server_initiate_a_vm_action", arguments: { id: vm.id, type: "enable_backups" } },
    }),
    references: [],
    since: V,
    appliesTo: (vm) => vm.data.status === "running",
    check(vm) {
      if (vm.data.backupsEnabled === undefined) return skip("the API did not report the backup state");
      if (vm.data.backupsEnabled) return pass();
      return fail("Automated backups are off", { backupsEnabled: false, backupCount: vm.data.backupCount });
    },
  }),
  defineRule({
    id: "SRV-007",
    title: "Running VM has no backup or snapshot at all",
    severity: "high",
    category: "reliability",
    product: "server",
    resourceKind: "server.vm",
    tags: ["backup"],
    rationale:
      "The VM has no automated backups, no stored backup and no snapshot, so there is no restore point of any kind. Any data loss on it is permanent.",
    remediation: { text: "Take a snapshot now and enable backups." },
    references: [],
    since: V,
    appliesTo: (vm) => vm.data.status === "running",
    check(vm) {
      if (vm.data.backupsEnabled === undefined) return skip("the API did not report the backup state");
      if (vm.data.backupsEnabled || vm.data.backupCount > 0 || vm.data.snapshotCount > 0) return pass();
      return fail("No backups, no stored backup and no snapshot", { backupsEnabled: false, backupCount: 0, snapshotCount: 0 });
    },
  }),
  defineRule({
    id: "SRV-008",
    title: "Powered-off VM is still billed",
    severity: "low",
    category: "cost",
    product: "server",
    resourceKind: "server.vm",
    tags: [],
    rationale:
      "A stopped VM keeps its disk, IP and size reserved and is billed as if it were running. VMs left off for a long time are usually forgotten.",
    remediation: { text: "A powered-off VM is still billed. Snapshot and delete it, or power it on." },
    references: [],
    since: V,
    appliesTo: (vm) => vm.data.status === "stopped",
    check(vm, ctx) {
      const fact = vm.data.stoppedSince;
      const since = fact?.ok ? fact.value : null;
      const t = parseDate(since ?? undefined);
      if (t !== undefined && daysSince(t, ctx.now) <= ctx.thresholds.stoppedVmDays) return pass();
      const days = t !== undefined ? daysSince(t, ctx.now) : null;
      if (days === null) {
        // Live API: the VM action history often has no power-off entry, so the stop date is unknown.
        return fail(`VM is ${UNKNOWN_STOP}`, {
          state: UNKNOWN_STOP,
          stoppedSince: null,
          daysStopped: null,
          priceMonthly: vm.data.priceMonthly ?? null,
          sizeSlug: vm.data.sizeSlug ?? null,
        });
      }
      return fail(`VM has been powered off for ${days} days`, {
        stoppedSince: ymd(t!),
        daysStopped: days,
        priceMonthly: vm.data.priceMonthly ?? null,
        sizeSlug: vm.data.sizeSlug ?? null,
      });
    },
  }),
  defineRule({
    id: "SRV-009",
    title: "VM runs an operating system past end of life",
    severity: "medium",
    tiered: true,
    category: "security",
    product: "server",
    resourceKind: "server.vm",
    tags: ["expiry"],
    rationale:
      "An operating system past its end of life gets no security updates, so every new vulnerability in its kernel and packages stays open. The longer it has been unsupported, the more public exploits apply to it.",
    remediation: { text: "Rebuild the VM on a supported release or migrate the workload." },
    references: ["https://ubuntu.com/about/release-cycle", "https://wiki.debian.org/LTS", "https://www.centos.org/centos-linux-eol/"],
    since: V,
    check(vm, ctx) {
      const entry = osEol(vm.data.image);
      if (!entry) return pass();
      const eol = parseDate(entry.eol)!;
      if (eol >= ctx.now) return pass();
      const days = daysSince(eol, ctx.now);
      return fail(
        `${entry.name} reached end of life on ${entry.eol} (${days} days ago)`,
        { os: entry.name, endOfLife: entry.eol, daysPast: days, image: vm.data.image.slug ?? vm.data.image.name ?? null },
        { severity: days > 365 ? "high" : "medium" },
      );
    },
  }),
  defineRule({
    id: "SRV-012",
    title: "Reserved IP is not assigned to any VM",
    severity: "low",
    category: "cost",
    product: "server",
    resourceKind: "server.reserved_ip",
    tags: [],
    rationale: "A reserved IP that is not attached to a VM is billed without serving anything. It is often left behind after a VM was deleted.",
    remediation: { text: "Assign it to a VM or release it; unassigned reserved IPs are billed." },
    references: [],
    since: V,
    check(ip) {
      if (ip.data.vmId !== null) return pass();
      return fail(`Reserved IP ${ip.data.ip} is not assigned`, { ip: ip.data.ip, region: ip.data.region ?? null });
    },
  }),
  defineRule({
    id: "SRV-013",
    title: "SSH key uses a weak algorithm or key size",
    severity: "medium",
    category: "security",
    product: "server",
    resourceKind: "server.ssh_key",
    tags: [],
    rationale:
      "DSA keys are disabled by default in current OpenSSH and RSA keys under 2048 bits are below current recommendations. A weak key can be factored or brute-forced, giving access to every VM it is installed on.",
    remediation: { text: "Replace it with an ed25519 key and remove the weak one." },
    references: ["https://csrc.nist.gov/pubs/sp/800/57/pt1/r5/final"],
    since: V,
    check(key, ctx) {
      const { keyType, bits } = key.data;
      if (keyType === "ssh-dss") return fail("SSH key uses DSA (ssh-dss)", { keyType });
      if (keyType === "ssh-rsa" && bits !== undefined && bits < ctx.thresholds.sshRsaMinBits) {
        return fail(`RSA key has ${bits} bits (minimum ${ctx.thresholds.sshRsaMinBits})`, { keyType, bits, minimumBits: ctx.thresholds.sshRsaMinBits });
      }
      if (keyType === undefined) return skip("the key type could not be parsed");
      return pass();
    },
  }),
  defineRule({
    id: "SRV-015",
    title: "Firewall change failed or is still pending",
    severity: "medium",
    category: "reliability",
    product: "server",
    resourceKind: "server.firewall",
    tags: ["network"],
    rationale:
      "A firewall whose last change failed or is still pending does not enforce the rules shown in the panel. Traffic may be allowed that the rules deny, or blocked that they allow.",
    remediation: { text: "The last change was not applied; re-apply the rules and check the firewall." },
    references: [],
    since: V,
    check(fw) {
      if (fw.data.status !== "failed" && fw.data.pendingChanges === 0) return pass();
      return fail(fw.data.status === "failed" ? "The last firewall change failed" : `${fw.data.pendingChanges} change(s) are pending`, {
        status: fw.data.status,
        pendingChanges: fw.data.pendingChanges,
      });
    },
  }),
];
