/**
 * The shared rule case table (section 12.2): for every rule at least one
 * failing and one passing resource, plus skips, tiers and boundaries.
 * registry.test.ts checks that every registered rule has a fail and a pass here.
 */
import type { Severity } from "../../src/types.js";
import {
  DAY,
  NOW,
  day,
  dns,
  domain,
  firewall,
  gap,
  missing,
  ok,
  order,
  reservedIp,
  rule,
  snapshot,
  sshKey,
  vm,
  zone,
  type RunOptions,
  type Spec,
} from "../helpers/resources.js";

export type Expect =
  | { outcome: "fail"; severity: Severity; message?: string | RegExp; evidence?: string[]; api?: string; text?: RegExp }
  | { outcome: "pass" }
  | { outcome: "skip" }
  | { outcome: "not_evaluated"; reason?: string };

export interface Case {
  rule: string;
  name: string;
  specs: Spec[];
  options?: RunOptions;
  expect: Expect;
}

const fail = (severity: Severity, extra: Omit<Extract<Expect, { outcome: "fail" }>, "outcome" | "severity"> = {}): Expect => ({ outcome: "fail", severity, ...extra });
const PASS: Expect = { outcome: "pass" };
/** The nameservers the live API assigned to a free-plan zone. */
const LIVE_NS1 = "lightning.parspack.net";
const LIVE_NS2 = "pasture.parspack.net";
const SKIP: Expect = { outcome: "skip" };

const web = vm("web-1", { id: "vm-web-1" });
const fwFor = (inbound: ReturnType<typeof rule>[], over: Parameters<typeof firewall>[1] = {}): Spec[] => [web, firewall("fw", { inbound, ...over })];
const FW = { target: "server.firewall:fw-fw" };

// ---------------------------------------------------------------- server

const SERVER: Case[] = [
  { rule: "SRV-001", name: "public VM without firewall", specs: [web], expect: fail("high", { message: /203\.0\.113\.10 and no firewall/, evidence: ["publicIps", "status"], text: /server_add_vms_to_a_firewall/ }) },
  { rule: "SRV-001", name: "VM with an attached firewall", specs: [web, firewall("fw", { vmIds: ["vm-web-1"] })], expect: PASS },
  { rule: "SRV-001", name: "VM without public IP is not applicable", specs: [vm("db", { publicIps: [] })], expect: SKIP },
  {
    rule: "SRV-001",
    name: "skipped when the firewall list failed",
    specs: [web],
    options: { gaps: [{ product: "server", gap: gap("server_error", "server_list_of_all_firewalls_for_a_user") }] },
    expect: SKIP,
  },

  { rule: "SRV-002", name: "ssh open to the world", specs: fwFor([rule("tcp", [[22, 22]])]), options: FW, expect: fail("high", { message: "tcp 22 from 0.0.0.0/0; attached to web-1", evidence: ["port", "rulePorts", "sources", "attachedVms"] }) },
  { rule: "SRV-002", name: "port range covering 22 over protocol all", specs: fwFor([rule("all", [[20, 25]], ["::/0"])]), options: FW, expect: fail("high", { message: /tcp 22 from ::\/0/ }) },
  { rule: "SRV-002", name: "ssh restricted to an office range", specs: fwFor([rule("tcp", [[22, 22]], ["198.51.100.0/24"])]), options: FW, expect: PASS },
  { rule: "SRV-002", name: "udp 22 is not ssh", specs: fwFor([rule("udp", [[22, 22]])]), options: FW, expect: PASS },
  { rule: "SRV-002", name: "unattached firewall is not applicable", specs: [firewall("fw", { vmIds: [], inbound: [rule("tcp", [[22, 22]])] })], options: FW, expect: SKIP },

  { rule: "SRV-003", name: "rdp open to the world", specs: fwFor([rule("tcp", [[3389, 3389]])]), options: FW, expect: fail("high", { message: /tcp 3389/ }) },
  { rule: "SRV-003", name: "no rdp rule", specs: fwFor([rule("tcp", [[443, 443]])]), options: FW, expect: PASS },

  {
    rule: "SRV-004",
    name: "mysql and redis open to the world",
    specs: fwFor([rule("tcp", [[3306, 3306], [6379, 6379]])]),
    options: FW,
    expect: fail("critical", { message: "tcp 3306, 6379 from 0.0.0.0/0; attached to web-1", evidence: ["ports", "sources", "attachedVms"] }),
  },
  { rule: "SRV-004", name: "range covering mongodb", specs: fwFor([rule("tcp", [[27000, 27100]])]), options: FW, expect: fail("critical", { message: /tcp 27017/ }) },
  { rule: "SRV-004", name: "postgres limited to the VPC", specs: fwFor([rule("tcp", [[5432, 5432]], ["10.0.0.0/8"])]), options: FW, expect: PASS },
  { rule: "SRV-004", name: "custom sensitive ports threshold", specs: fwFor([rule("tcp", [[8080, 8080]])]), options: { ...FW, thresholds: { sensitivePorts: [8080] } }, expect: fail("critical", { message: /tcp 8080/ }) },

  { rule: "SRV-005", name: "all tcp ports open", specs: fwFor([rule("tcp", "all")]), options: FW, expect: fail("critical", { message: "All tcp ports are open to the internet", evidence: ["protocols", "sources", "attachedVms"] }) },
  { rule: "SRV-005", name: "all protocols and ports open", specs: fwFor([rule("all", "all", ["0.0.0.0/0", "::/0"])]), options: FW, expect: fail("critical", { message: /All all ports/ }) },
  { rule: "SRV-005", name: "icmp from anywhere is fine", specs: fwFor([rule("icmp", "all")]), options: FW, expect: PASS },
  { rule: "SRV-005", name: "all ports from a private range", specs: fwFor([rule("tcp", "all", ["10.0.0.0/8"])]), options: FW, expect: PASS },

  { rule: "SRV-006", name: "backups off", specs: [vm("web-1", { backupsEnabled: false, backupCount: 0 })], expect: fail("medium", { evidence: ["backupsEnabled", "backupCount"], api: "server_initiate_a_vm_action" }) },
  { rule: "SRV-006", name: "backups on", specs: [vm("web-1", { backupsEnabled: true })], expect: PASS },
  { rule: "SRV-006", name: "unknown backup state is skipped", specs: [vm("web-1", { backupsEnabled: undefined })], expect: SKIP },
  { rule: "SRV-006", name: "stopped VM is not applicable", specs: [vm("web-1", { status: "stopped", rawStatus: "off", backupsEnabled: false })], expect: SKIP },

  { rule: "SRV-007", name: "no restore point at all", specs: [vm("web-1", { backupsEnabled: false, backupCount: 0, snapshotCount: 0 })], expect: fail("high", { message: /No backups/ }) },
  { rule: "SRV-007", name: "a snapshot is a restore point", specs: [vm("web-1", { backupsEnabled: false, backupCount: 0, snapshotCount: 1 })], expect: PASS },
  { rule: "SRV-007", name: "unknown backup state is skipped", specs: [vm("web-1", { backupsEnabled: undefined, backupCount: 0 })], expect: SKIP },

  { rule: "SRV-008", name: "powered off for 41 days", specs: [vm("legacy", { status: "stopped", rawStatus: "off", stoppedSince: ok<string | null>(day(-41)) })], expect: fail("low", { message: "VM has been powered off for 41 days", evidence: ["stoppedSince", "daysStopped", "priceMonthly", "sizeSlug"] }) },
  { rule: "SRV-008", name: "boundary: 7 days passes", specs: [vm("legacy", { status: "stopped", rawStatus: "off", stoppedSince: ok<string | null>(day(-7)) })], expect: PASS },
  { rule: "SRV-008", name: "boundary: 8 days fails", specs: [vm("legacy", { status: "stopped", rawStatus: "off", stoppedSince: ok<string | null>(day(-8)) })], expect: fail("low", { message: /8 days/ }) },
  { rule: "SRV-008", name: "unknown stop date fails", specs: [vm("legacy", { status: "stopped", rawStatus: "off", stoppedSince: missing("server_error") })], expect: fail("low", { message: "VM is powered off; the API does not report since when", evidence: ["state", "stoppedSince", "daysStopped", "priceMonthly", "sizeSlug"] }) },
  { rule: "SRV-008", name: "running VM is not applicable", specs: [web], expect: SKIP },

  { rule: "SRV-009", name: "Ubuntu 18.04, more than a year past EOL", specs: [vm("old", { image: { distribution: "ubuntu", name: "18.04 (LTS) x64", slug: "ubuntu-18-04-x64" } })], expect: fail("high", { message: /Ubuntu 18\.04 reached end of life on 2023-05-31/, evidence: ["os", "endOfLife", "daysPast", "image"] }) },
  {
    rule: "SRV-009",
    name: "tier: 365 days past EOL is medium",
    specs: [vm("old", { image: { distribution: "ubuntu", slug: "ubuntu-20-04-x64" } })],
    options: { now: Date.parse("2025-05-31T00:00:00Z") + 365 * DAY + 3_600_000 },
    expect: fail("medium", { message: /365 days ago/ }),
  },
  {
    rule: "SRV-009",
    name: "tier: 366 days past EOL is high",
    specs: [vm("old", { image: { distribution: "ubuntu", slug: "ubuntu-20-04-x64" } })],
    options: { now: Date.parse("2025-05-31T00:00:00Z") + 366 * DAY },
    expect: fail("high", { message: /366 days ago/ }),
  },
  { rule: "SRV-009", name: "Debian 10", specs: [vm("old", { image: { distribution: "debian", name: "Debian 10 x64", slug: "debian-10-x64" } })], expect: fail("high", { message: /Debian 10/ }) },
  { rule: "SRV-009", name: "supported release", specs: [web], expect: PASS },
  { rule: "SRV-009", name: "before the EOL date", specs: [vm("old", { image: { distribution: "ubuntu", slug: "ubuntu-20-04-x64" } })], options: { now: Date.parse("2025-01-01T00:00:00Z") }, expect: PASS },

  { rule: "SRV-012", name: "unassigned reserved IP", specs: [reservedIp("203.0.113.40", { vmId: null })], expect: fail("low", { message: "Reserved IP 203.0.113.40 is not assigned", evidence: ["ip", "region"] }) },
  { rule: "SRV-012", name: "assigned reserved IP", specs: [reservedIp("203.0.113.10")], expect: PASS },

  { rule: "SRV-013", name: "RSA 1024", specs: [sshKey("old", { keyType: "ssh-rsa", bits: 1024 })], expect: fail("medium", { message: "RSA key has 1024 bits (minimum 2048)", evidence: ["keyType", "bits", "minimumBits"] }) },
  { rule: "SRV-013", name: "boundary: RSA 2047 fails", specs: [sshKey("old", { keyType: "ssh-rsa", bits: 2047 })], expect: fail("medium") },
  { rule: "SRV-013", name: "boundary: RSA 2048 passes", specs: [sshKey("ok", { keyType: "ssh-rsa", bits: 2048 })], expect: PASS },
  { rule: "SRV-013", name: "DSA", specs: [sshKey("dsa", { keyType: "ssh-dss" })], expect: fail("medium", { message: /DSA/ }) },
  { rule: "SRV-013", name: "ed25519", specs: [sshKey("new", { keyType: "ssh-ed25519" })], expect: PASS },
  { rule: "SRV-013", name: "unparsable key is skipped", specs: [sshKey("odd", {})], expect: SKIP },

  { rule: "SRV-015", name: "failed change", specs: [firewall("fw", { status: "failed" })], expect: fail("medium", { message: "The last firewall change failed", evidence: ["status", "pendingChanges"] }) },
  { rule: "SRV-015", name: "pending changes", specs: [firewall("fw", { status: "waiting", pendingChanges: 2 })], expect: fail("medium", { message: "2 change(s) are pending" }) },
  { rule: "SRV-015", name: "applied", specs: [firewall("fw")], expect: PASS },
];

// ---------------------------------------------------------------- CDN zone

const Z = "example.com";
const ZT = { target: `cdn.zone:${Z}` };
const proxiedA = dns(Z, "@", "A", ["203.0.113.10"], { proxy: "cdn-smart-caching" });
const mx = dns(Z, "@", "MX", ["mail.example.com."], { priority: 10 });
const txt = (host: string, value: string): Spec => dns(Z, host, "TXT", [value]);
const mailZone = (...records: Spec[]): Spec[] => [zone(Z), mx, ...records];

const CDN: Case[] = [
  { rule: "CDN-001", name: "HSTS off", specs: [zone(Z, { hsts: ok({ enabled: false }) })], expect: fail("medium", { message: "HSTS is disabled", evidence: ["hstsEnabled"], api: "cdn_update_hsts" }) },
  { rule: "CDN-001", name: "HSTS on", specs: [zone(Z)], expect: PASS },
  { rule: "CDN-001", name: "HSTS unreadable", specs: [zone(Z, { hsts: missing("forbidden", "cdn_index_hsts") })], expect: { outcome: "not_evaluated", reason: "forbidden" } },

  { rule: "CDN-003", name: "TLS 1.0", specs: [zone(Z, { minTls: ok("1.0") })], expect: fail("high", { message: "Minimum TLS version is 1.0", evidence: ["min_tls_version"], api: "cdn_update_min_tls_version" }) },
  { rule: "CDN-003", name: "boundary: TLS 1.1 fails", specs: [zone(Z, { minTls: ok("1.1") })], expect: fail("high") },
  { rule: "CDN-003", name: "boundary: TLS 1.2 passes", specs: [zone(Z, { minTls: ok("1.2") })], expect: PASS },
  { rule: "CDN-003", name: "TLS 1.3 passes", specs: [zone(Z, { minTls: ok("1.3") })], expect: PASS },
  { rule: "CDN-003", name: "unknown value is skipped", specs: [zone(Z, { minTls: ok("") })], expect: SKIP },

  { rule: "CDN-004", name: "no HTTPS redirect", specs: [zone(Z, { httpsRedirect: ok({ enabled: false }) })], expect: fail("medium", { evidence: ["httpsRedirect"], api: "cdn_update_https_convertor" }) },
  { rule: "CDN-004", name: "HTTPS redirect on", specs: [zone(Z)], expect: PASS },

  { rule: "CDN-005", name: "DDoS action none", specs: [zone(Z, { ddos: ok({ action: "none", trustTime: 1800 }) })], expect: fail("medium", { message: "DDoS action is none", api: "cdn_update_ddos_action" }) },
  { rule: "CDN-005", name: "DDoS js challenge", specs: [zone(Z)], expect: PASS },

  { rule: "CDN-006", name: "no rate limit", specs: [zone(Z, { rateLimits: ok([]) }), proxiedA], options: ZT, expect: fail("medium", { message: "No enabled rate-limit rule", evidence: ["enabledRules", "values"] }) },
  { rule: "CDN-006", name: "rate limit on another path", specs: [zone(Z, { rateLimits: ok([{ id: "1", value: "/images/*", enabled: true }]) }), proxiedA], options: ZT, expect: fail("medium", { message: /covers login/ }) },
  { rule: "CDN-006", name: "disabled login rule", specs: [zone(Z, { rateLimits: ok([{ id: "1", value: "/wp-login.php", enabled: false }]) }), proxiedA], options: ZT, expect: fail("medium") },
  { rule: "CDN-006", name: "api rule", specs: [zone(Z, { rateLimits: ok([{ id: "1", value: "https://example.com/api/*", enabled: true }]) }), proxiedA], options: ZT, expect: PASS },
  { rule: "CDN-006", name: "catch-all rule", specs: [zone(Z, { rateLimits: ok([{ id: "1", value: "https://example.com/*", enabled: true }]) }), proxiedA], options: ZT, expect: PASS },
  { rule: "CDN-006", name: "zone without proxied records is not applicable", specs: [zone(Z, { rateLimits: ok([]) })], expect: SKIP },

  { rule: "CDN-007", name: "free plan has no WAF", specs: [zone(Z, { plan: "free", waf: missing("plan_limit", "cdn_index_modsec_rules") })], expect: fail("info", { message: "The free plan has no WAF", evidence: ["plan"] }) },
  { rule: "CDN-007", name: "WAF available", specs: [zone(Z)], expect: PASS },
  { rule: "CDN-007", name: "WAF unreadable for another reason", specs: [zone(Z, { waf: missing("server_error") })], expect: SKIP },

  { rule: "CDN-013", name: "DNSSEC off", specs: [zone(Z, { dnssec: ok({ enabled: false }) })], expect: fail("low", { evidence: ["dnssec"], api: "cdn_update_dns_sec_status" }) },
  { rule: "CDN-013", name: "DNSSEC on", specs: [zone(Z)], expect: PASS },

  { rule: "CDN-014", name: "MX without SPF", specs: mailZone(), options: ZT, expect: fail("medium", { message: "No SPF record", evidence: ["spfRecords"] }) },
  { rule: "CDN-014", name: "tier: +all is high", specs: mailZone(txt("@", "v=spf1 +all")), options: ZT, expect: fail("high", { message: /allows any sender/ }) },
  { rule: "CDN-014", name: "tier: ?all is low", specs: mailZone(txt("@", "v=spf1 mx ?all")), options: ZT, expect: fail("low", { message: /\?all/ }) },
  { rule: "CDN-014", name: "tier: no all is low", specs: mailZone(txt("@", "v=spf1 mx")), options: ZT, expect: fail("low", { message: /no all mechanism/ }) },
  { rule: "CDN-014", name: "two SPF records", specs: [zone(Z), mx, dns(Z, "@", "TXT", ["v=spf1 mx -all", "v=spf1 a ~all"])], options: ZT, expect: fail("medium", { message: "Multiple SPF records" }) },
  { rule: "CDN-014", name: "strict SPF", specs: mailZone(txt("@", "v=spf1 mx include:_spf.example.net -all")), options: ZT, expect: PASS },
  { rule: "CDN-014", name: "redirect counts as an all", specs: mailZone(txt("@", "v=spf1 redirect=_spf.example.net")), options: ZT, expect: PASS },
  { rule: "CDN-014", name: "no MX is not applicable", specs: [zone(Z)], expect: SKIP },
  { rule: "CDN-014", name: "null MX is not applicable", specs: [zone(Z), dns(Z, "@", "MX", ["."])], options: ZT, expect: SKIP },

  { rule: "CDN-015", name: "no DMARC", specs: mailZone(), options: ZT, expect: fail("medium", { message: "No DMARC record" }) },
  { rule: "CDN-015", name: "tier: p=none is low", specs: mailZone(txt("_dmarc", "v=DMARC1; p=none; rua=mailto:d@example.com")), options: ZT, expect: fail("low", { message: "DMARC policy is p=none", evidence: ["record", "policy"] }) },
  { rule: "CDN-015", name: "p=reject", specs: mailZone(txt("_dmarc", "v=DMARC1; p=reject")), options: ZT, expect: PASS },

  { rule: "CDN-016", name: "no DKIM", specs: mailZone(), options: ZT, expect: fail("low", { evidence: ["dkimRecords"] }) },
  { rule: "CDN-016", name: "DKIM TXT", specs: mailZone(txt("s1._domainkey", "v=DKIM1; k=rsa; p=MIGf")), options: ZT, expect: PASS },
  { rule: "CDN-016", name: "DKIM CNAME", specs: mailZone(dns(Z, "mh._domainkey", "CNAME", ["mh._domainkey.mailhost.example."])), options: ZT, expect: PASS },

  { rule: "CDN-017", name: "origin over http", specs: [zone(Z, { upstream: ok({ type: "http" }) })], expect: fail("medium", { api: "cdn_update_edge_to_upstream_connection" }) },
  { rule: "CDN-017", name: "origin over https", specs: [zone(Z)], expect: PASS },

  { rule: "CDN-018", name: "ns_status false", specs: [zone(Z, { service: ok({ nsStatus: false }) })], expect: fail("high", { message: /ns_status false/, evidence: ["assigned", "current", "nsStatus"] }) },
  {
    rule: "CDN-018",
    name: "ns_status false with current_ns empty still fires",
    specs: [zone(Z, { service: ok({ nsStatus: false }), nameservers: ok({ assigned: [LIVE_NS1, LIVE_NS2], current: [] }) })],
    expect: fail("high", { message: `The zone reports its nameservers are not delegated (ns_status false); assigned: ${LIVE_NS1}, ${LIVE_NS2}` }),
  },
  {
    rule: "CDN-018",
    name: "ns_status unreadable, current nameservers elsewhere",
    specs: [zone(Z, { service: missing("server_error"), nameservers: ok({ assigned: ["ns1.parspack.net"], current: ["ns1.registrar.example"] }) })],
    expect: fail("high", { message: /ns1\.registrar\.example are not the assigned/ }),
  },
  {
    rule: "CDN-018",
    name: "ns_status not reported, current nameservers elsewhere",
    specs: [zone(Z, { service: ok({ proxy: true }), nameservers: ok({ assigned: ["ns1.parspack.net"], current: ["ns1.registrar.example"] }) })],
    expect: fail("high"),
  },
  { rule: "CDN-018", name: "assigned nameservers in use", specs: [zone(Z)], expect: PASS },
  // Live API (regression): current_ns [] for a delegated zone; ns_status true decides.
  { rule: "CDN-018", name: "live: ns_status true, current_ns empty passes", specs: [zone(Z, { service: ok({ proxy: true, nsStatus: true }), nameservers: ok({ assigned: [LIVE_NS1, LIVE_NS2], current: [] }) })], expect: PASS },
  {
    rule: "CDN-018",
    name: "ns_status is primary over a differing current_ns",
    specs: [zone(Z, { service: ok({ nsStatus: true }), nameservers: ok({ assigned: [LIVE_NS1, LIVE_NS2], current: ["ns1.registrar.example"] }) })],
    expect: PASS,
  },
  {
    rule: "CDN-018",
    name: "ns_status not reported and current_ns empty is not evaluated",
    specs: [zone(Z, { service: ok({ proxy: true }), nameservers: ok({ assigned: [LIVE_NS1, LIVE_NS2], current: [] }) })],
    expect: { outcome: "not_evaluated", reason: "insufficient_data" },
  },
  {
    rule: "CDN-018",
    name: "nothing readable is not evaluated",
    specs: [zone(Z, { service: missing("server_error"), nameservers: missing("server_error") })],
    expect: { outcome: "not_evaluated", reason: "insufficient_data" },
  },

  { rule: "CDN-020", name: "tier: 5 days is critical", specs: [zone(Z, { certificates: ok([{ domain: Z, status: "ok", expiresAt: day(5) }]) })], expect: fail("critical", { message: "A certificate expires in 5 days", evidence: ["certificates", "daysLeft"] }) },
  { rule: "CDN-020", name: "boundary: 7 days is critical", specs: [zone(Z, { certificates: ok([{ domain: Z, status: "ok", expiresAt: day(7) }]) })], expect: fail("critical") },
  { rule: "CDN-020", name: "boundary: 8 days is high", specs: [zone(Z, { certificates: ok([{ domain: Z, status: "ok", expiresAt: day(8) }]) })], expect: fail("high") },
  { rule: "CDN-020", name: "boundary: 30 days is high", specs: [zone(Z, { certificates: ok([{ domain: Z, status: "ok", expiresAt: day(30) }]) })], expect: fail("high") },
  { rule: "CDN-020", name: "boundary: 31 days passes", specs: [zone(Z, { certificates: ok([{ domain: Z, status: "ok", expiresAt: day(31) }]) })], expect: PASS },
  { rule: "CDN-020", name: "expired", specs: [zone(Z, { certificates: ok([{ domain: Z, status: "ok", expiresAt: day(-3) }]) })], expect: fail("critical", { message: "A certificate expired 3 days ago" }) },
  { rule: "CDN-020", name: "error status", specs: [zone(Z, { certificates: ok([{ domain: Z, status: "failed", expiresAt: day(90) }]) })], expect: fail("high", { message: "A certificate is in an error state" }) },
  { rule: "CDN-020", name: "inactive certificate is ignored", specs: [zone(Z, { certificates: ok([{ domain: Z, status: "ok", expiresAt: day(2), active: false }]) })], expect: PASS },
];

// ---------------------------------------------------------------- CDN DNS records

const rec = (host: string, type: string): RunOptions => ({ target: `cdn.dns_record:${Z}/${host}/${type}` });

const CDN_DNS: Case[] = [
  {
    rule: "CDN-009",
    name: "mail A record on the proxied origin IP",
    specs: [zone(Z), proxiedA, dns(Z, "mail", "A", ["203.0.113.10"], { proxy: "direct" }), mx],
    options: rec("mail", "A"),
    expect: fail("high", { message: "mail.example.com (direct) resolves to 203.0.113.10, the IP of proxied example.com", evidence: ["ip", "proxiedHosts", "referencedByMx"] }),
  },
  {
    rule: "CDN-009",
    name: "IPv6 compared canonically",
    specs: [zone(Z), dns(Z, "@", "AAAA", ["2001:db8::1"], { proxy: "cdn-smart-caching" }), dns(Z, "ftp", "AAAA", ["2001:0db8:0:0::1"], { proxy: "direct" })],
    options: rec("ftp", "AAAA"),
    expect: fail("high"),
  },
  { rule: "CDN-009", name: "direct record on another IP", specs: [zone(Z), proxiedA, dns(Z, "mail", "A", ["198.51.100.7"], { proxy: "direct" })], options: rec("mail", "A"), expect: PASS },
  { rule: "CDN-009", name: "disabled value does not count", specs: [zone(Z), proxiedA, dns(Z, "mail", "A", ["203.0.113.10"], { proxy: "direct", disabled: true })], options: rec("mail", "A"), expect: PASS },
  { rule: "CDN-009", name: "proxied record is not applicable", specs: [zone(Z), proxiedA], options: rec("@", "A"), expect: SKIP },

  {
    rule: "CDN-010",
    name: "MX target proxied",
    specs: [zone(Z), dns(Z, "mx", "A", ["203.0.113.50"], { proxy: "cdn-no-caching" }), dns(Z, "@", "MX", ["mx.example.com."], { priority: 10 })],
    options: rec("@", "MX"),
    expect: fail("high", { message: "MX target mx.example.com is proxied (cdn-no-caching)", evidence: ["mxTargets", "proxiedRecords", "proxy"], api: "cdn_update_dns_record" }),
  },
  { rule: "CDN-010", name: "MX target direct", specs: [zone(Z), dns(Z, "mail", "A", ["203.0.113.50"], { proxy: "direct" }), mx], options: rec("@", "MX"), expect: PASS },
  { rule: "CDN-010", name: "MX outside the zone", specs: [zone(Z), proxiedA, dns(Z, "@", "MX", ["mx1.mailhost.example."])], options: rec("@", "MX"), expect: PASS },
  { rule: "CDN-010", name: "no enabled MX value is skipped", specs: [zone(Z), dns(Z, "@", "MX", ["mail.example.com."], { disabled: true })], options: rec("@", "MX"), expect: SKIP },

  { rule: "CDN-011", name: "proxied wildcard", specs: [zone(Z), dns(Z, "*", "A", ["203.0.113.10"], { proxy: "cdn-static-caching" })], options: rec("*", "A"), expect: fail("low", { message: /Wildcard \*\.example\.com is proxied/, evidence: ["host", "type", "proxy"] }) },
  { rule: "CDN-011", name: "direct wildcard", specs: [zone(Z), dns(Z, "*", "A", ["203.0.113.10"], { proxy: "direct" })], options: rec("*", "A"), expect: PASS },
  { rule: "CDN-011", name: "plain record is not applicable", specs: [zone(Z), proxiedA], options: rec("@", "A"), expect: SKIP },

  { rule: "CDN-012", name: "stale ACME record", specs: [zone(Z), txt("_acme-challenge", "abc")], options: rec("_acme-challenge", "TXT"), expect: fail("low", { evidence: ["fqdn", "validates"] }) },
  { rule: "CDN-012", name: "ACME record for a pending order", specs: [zone(Z), txt("_acme-challenge", "abc"), order(Z, { state: "pending", rawStatus: "first", expiresAt: undefined })], options: rec("_acme-challenge", "TXT"), expect: PASS },
  { rule: "CDN-012", name: "pending order via a SAN", specs: [zone(Z), txt("_acme-challenge.shop", "abc"), order("other.org", { state: "pending", rawStatus: "first", sans: [{ name: "shop.example.com", isIp: false }] })], options: rec("_acme-challenge.shop", "TXT"), expect: PASS },
  {
    rule: "CDN-012",
    name: "needs the SSL product",
    specs: [zone(Z), txt("_acme-challenge", "abc")],
    options: { ...rec("_acme-challenge", "TXT"), status: { ssl: "no_access" } },
    expect: { outcome: "not_evaluated", reason: "product_unavailable" },
  },
];

// ---------------------------------------------------------------- SSL

const SSL: Case[] = [
  { rule: "SSL-001", name: "tier: paid order pending 12 days is high", specs: [order("example.com", { state: "pending", rawStatus: "first", paid: true, createdAt: day(-12) })], expect: fail("high", { message: 'Order has been in status "first" for 12 days (paid)', evidence: ["rawStatus", "ageDays", "paid"] }) },
  { rule: "SSL-001", name: "tier: unpaid order is medium", specs: [order("example.com", { state: "pending", rawStatus: "first", paid: false, createdAt: day(-12) })], expect: fail("medium") },
  { rule: "SSL-001", name: "boundary: 3 days passes", specs: [order("example.com", { state: "pending", rawStatus: "first", createdAt: day(-3) })], expect: PASS },
  { rule: "SSL-001", name: "boundary: 4 days fails", specs: [order("example.com", { state: "pending", rawStatus: "first", createdAt: day(-4) })], expect: fail("high") },
  { rule: "SSL-001", name: "no creation date is skipped", specs: [order("example.com", { state: "pending", rawStatus: "first", createdAt: undefined })], expect: SKIP },
  { rule: "SSL-001", name: "issued order is not applicable", specs: [order("example.com")], expect: SKIP },

  { rule: "SSL-003", name: "tier: 5 days is critical", specs: [order("example.com", { expiresAt: day(5) })], expect: fail("critical", { message: /expires in 5 days/, evidence: ["domain", "expiresAt", "daysLeft", "rawStatus"] }) },
  { rule: "SSL-003", name: "boundary: 7 days is critical", specs: [order("example.com", { expiresAt: day(7) })], expect: fail("critical") },
  { rule: "SSL-003", name: "boundary: 8 days is high", specs: [order("example.com", { expiresAt: day(8) })], expect: fail("high") },
  { rule: "SSL-003", name: "boundary: 30 days is high", specs: [order("example.com", { expiresAt: day(30) })], expect: fail("high") },
  { rule: "SSL-003", name: "boundary: 31 days passes", specs: [order("example.com", { expiresAt: day(31) })], expect: PASS },
  { rule: "SSL-003", name: "expired certificate for an owned domain", specs: [order("example.com", { state: "expired", rawStatus: "expired", expiresAt: day(-10) }), domain("example.com")], expect: fail("critical", { message: /expired on/ }) },
  { rule: "SSL-003", name: "expired certificate for a domain no longer owned", specs: [order("gone.example", { state: "expired", rawStatus: "expired", expiresAt: day(-10) })], expect: PASS },
  { rule: "SSL-003", name: "no expiry date is skipped", specs: [order("example.com", { expiresAt: undefined })], expect: SKIP },

  {
    rule: "SSL-004",
    name: "order domain one character from a CDN zone",
    specs: [order("mahashid-gallery.ir", { state: "pending", rawStatus: "first" }), zone("mahshid-gallery.ir")],
    expect: fail("high", { message: "Order domain mahashid-gallery.ir looks like mahshid-gallery.ir (distance 1), found in CDN", evidence: ["orderDomain", "similarTo", "distance", "foundIn"] }),
  },
  { rule: "SSL-004", name: "transposition", specs: [order("exmaple.com"), domain("example.com")], expect: fail("high", { message: /looks like example\.com \(distance 1\), found in Domains/ }) },
  { rule: "SSL-004", name: "subdomain of an owned domain", specs: [order("shop.example.com"), domain("example.com")], expect: PASS },
  { rule: "SSL-004", name: "www and wildcard are ignored", specs: [order("*.example.com", { sans: [{ name: "www.example.com", isIp: false }] }), domain("example.com")], expect: PASS },
  { rule: "SSL-004", name: "unrelated domain", specs: [order("another-business.org"), domain("example.com")], expect: PASS },
  { rule: "SSL-004", name: "short names allow no edits", specs: [order("b.io"), domain("a.io")], expect: PASS },
  { rule: "SSL-004", name: "no owned domains is not applicable", specs: [order("exmaple.com")], expect: SKIP },
];

// ---------------------------------------------------------------- domains

const D = "example.com";
const DOMAIN: Case[] = [
  { rule: "DOM-001", name: "tier: 5 days is critical", specs: [domain(D, { expiresAt: day(5) })], expect: fail("critical", { message: /expires in 5 days/, evidence: ["expiresAt", "daysLeft"], text: /domain_renew_domain/ }) },
  { rule: "DOM-001", name: "boundary: 7 days is critical", specs: [domain(D, { expiresAt: day(7) })], expect: fail("critical") },
  { rule: "DOM-001", name: "boundary: 8 days is high", specs: [domain(D, { expiresAt: day(8) })], expect: fail("high") },
  { rule: "DOM-001", name: "boundary: 30 days is high", specs: [domain(D, { expiresAt: day(30) })], expect: fail("high") },
  { rule: "DOM-001", name: "boundary: 31 days is medium", specs: [domain(D, { expiresAt: day(31) })], expect: fail("medium") },
  { rule: "DOM-001", name: "boundary: 60 days is medium", specs: [domain(D, { expiresAt: day(60) })], expect: fail("medium") },
  { rule: "DOM-001", name: "boundary: 61 days passes", specs: [domain(D, { expiresAt: day(61) })], expect: PASS },
  { rule: "DOM-001", name: "expired", specs: [domain(D, { expiresAt: day(-2) })], expect: fail("critical", { message: /expired 2 days ago/ }) },
  { rule: "DOM-001", name: "inactive domain is not applicable", specs: [domain(D, { status: "Cancelled", expiresAt: day(5) })], expect: SKIP },
  { rule: "DOM-001", name: "no expiry date is skipped", specs: [domain(D, { expiresAt: undefined })], expect: SKIP },

  { rule: "DOM-002", name: "lock off", specs: [domain(D, { details: ok({ locked: false, cdnNameservers: [], hostNameservers: [] }) })], expect: fail("medium", { message: "Registrar lock is off", evidence: ["locked", "tld"], api: "domain_update_domain_lock" }) },
  { rule: "DOM-002", name: "lock on", specs: [domain(D)], expect: PASS },
  { rule: "DOM-002", name: ".ir is exempt by default", specs: [domain("example.ir", { details: ok({ locked: false, cdnNameservers: [], hostNameservers: [] }) })], expect: SKIP },
  { rule: "DOM-002", name: "empty exemption list", specs: [domain("example.ir", { details: ok({ locked: false, cdnNameservers: [], hostNameservers: [] }) })], options: { thresholds: { lockExemptTlds: [] } }, expect: fail("medium") },
  { rule: "DOM-002", name: "details unreadable", specs: [domain(D, { details: missing("forbidden") })], expect: { outcome: "not_evaluated", reason: "forbidden" } },

  {
    rule: "DOM-004",
    name: "nameservers elsewhere",
    specs: [domain(D, { nameservers: ok(["ns1.registrar.example", "ns2.registrar.example"]) }), zone(D)],
    expect: fail("high", { message: /are not the zone's ns1\.parspack\.net, ns2\.parspack\.net/, evidence: ["expected", "actual", "zone"], api: "domain_update_name_servers" }),
  },
  { rule: "DOM-004", name: "tier: mixed set is medium", specs: [domain(D, { nameservers: ok(["ns1.parspack.net", "ns9.other.example"]) }), zone(D)], expect: fail("medium", { message: "Only 1 of 2 nameservers belong to the zone" }) },
  { rule: "DOM-004", name: "zone nameservers in use", specs: [domain(D), zone(D)], expect: PASS },
  { rule: "DOM-004", name: "domain without a zone is not applicable", specs: [domain(D)], expect: SKIP },
  { rule: "DOM-004", name: "needs the CDN product", specs: [domain(D), zone(D)], options: { status: { cdn: "no_access" } }, expect: { outcome: "not_evaluated", reason: "product_unavailable" } },

  { rule: "DOM-006", name: "single nameserver", specs: [domain(D, { nameservers: ok(["ns1.example.net"]) })], expect: fail("medium", { message: "Domain has 1 nameserver(s)", evidence: ["nameservers"] }) },
  { rule: "DOM-006", name: "duplicates count once", specs: [domain(D, { nameservers: ok(["ns1.example.net", "ns1.example.net"]) })], expect: fail("medium") },
  { rule: "DOM-006", name: "two nameservers", specs: [domain(D)], expect: PASS },
  { rule: "DOM-006", name: "nameservers unreadable", specs: [domain(D, { nameservers: missing("server_error") })], expect: { outcome: "not_evaluated", reason: "server_error" } },
];

export const CASES: readonly Case[] = [...SERVER, ...CDN, ...CDN_DNS, ...SSL, ...DOMAIN];
export const casesFor = (prefix: string): Case[] => CASES.filter((c) => c.rule.startsWith(prefix));
export { NOW };
