/**
 * The built-in sample account "demo-agency" used by --demo: 3 VMs, 2 firewalls,
 * 4 zones, 5 SSL orders and 6 domains, built to trigger a readable spread of
 * findings (including the SSL order typo). Dates are relative to the audit's
 * clock so the demo shows the same findings whenever it runs. Synthetic data:
 * documentation IP ranges (RFC 5737) and made-up names.
 */
import type { Fact, Gap, Inventory, ZoneData, DnsRecordData } from "../types.js";
import { InventoryBuilder } from "../inventory/builder.js";

const DAY = 86_400_000;

const ok = <T>(value: T): Fact<T> => ({ ok: true, value });
const planLimit = (operation: string, zone: string): Gap => ({
  operation,
  reason: "plan_limit",
  httpStatus: 403,
  message: `${operation}: HTTP 403 Forbidden Hint: Not available on this zone's CDN plan`,
  resource: `cdn.zone:${zone}`,
});

interface ZoneSpec {
  domain: string;
  uuid: string;
  plan: string;
  ddos?: string;
  minTls?: string;
  hsts?: boolean;
  https?: boolean;
  dnssec?: boolean;
  upstream?: string;
  rateLimits?: Array<{ value: string; enabled: boolean }>;
  wafPlanLimited?: boolean;
  assigned: string[];
  current: string[];
  nsStatus: boolean;
  certDays: number;
  records: Array<[host: string, type: string, proxy: string, values: string[], priority?: number]>;
}

export const DEMO_LABEL = "demo-agency";

export function demoInventory(now: number): Inventory {
  const at = (days: number): string => new Date(now + days * DAY).toISOString();
  const b = new InventoryBuilder();

  // ---------------------------------------------------------------- Cloud Server
  const vm = (
    id: string,
    name: string,
    o: { status: "running" | "stopped"; raw: string; ip: string; priv: string; image: { distribution: string; name: string; slug: string }; backups: boolean; snapshots: number; price: number; stoppedDays?: number },
  ): void => {
    b.add({
      kind: "server.vm",
      id,
      name,
      data: {
        status: o.status,
        rawStatus: o.raw,
        locked: false,
        createdAt: at(-400),
        vcpus: 2,
        memoryMb: 4096,
        diskGb: 80,
        sizeSlug: "g2-4gb",
        priceMonthly: o.price,
        region: "tehran11",
        image: o.image,
        publicIps: [o.ip],
        privateIps: [o.priv],
        backupsEnabled: o.backups,
        backupCount: o.backups ? 3 : 0,
        snapshotCount: o.snapshots,
        vpcUuid: "5d1c2a90-6c1e-4f0b-9a57-0c1b2d3e4f50",
        ...(o.stoppedDays !== undefined ? { stoppedSince: ok<string | null>(at(-o.stoppedDays)) } : {}),
      },
    });
  };
  vm("63e1-971a-654f-6bac", "web-1", {
    status: "running",
    raw: "active",
    ip: "203.0.113.10",
    priv: "10.10.0.11",
    image: { distribution: "ubuntu", name: "22.04 (LTS) x64", slug: "ubuntu-22-04-x64" },
    backups: true,
    snapshots: 1,
    price: 12,
  });
  vm("84d5-9ee1-35a0-6041", "db-1", {
    status: "running",
    raw: "active",
    ip: "203.0.113.20",
    priv: "10.10.0.12",
    image: { distribution: "ubuntu", name: "24.04 (LTS) x64", slug: "ubuntu-24-04-x64" },
    backups: true,
    snapshots: 0,
    price: 24,
  });
  vm("2bff-7bf0-bdff-258a", "legacy-app", {
    status: "stopped",
    raw: "off",
    ip: "203.0.113.30",
    priv: "10.10.0.13",
    image: { distribution: "debian", name: "Debian 12 x64", slug: "debian-12-x64" },
    backups: false,
    snapshots: 0,
    price: 6,
    stoppedDays: 41,
  });

  b.add({
    kind: "server.firewall",
    id: "1",
    name: "fw-web",
    data: {
      status: "succeeded",
      pendingChanges: 0,
      vmIds: ["63e1-971a-654f-6bac", "2bff-7bf0-bdff-258a"],
      inbound: [
        { protocol: "tcp", ports: [[80, 80]], addresses: ["0.0.0.0/0", "::/0"] },
        { protocol: "tcp", ports: [[443, 443]], addresses: ["0.0.0.0/0", "::/0"] },
        { protocol: "tcp", ports: [[22, 22]], addresses: ["198.51.100.0/24"] },
      ],
      outbound: [{ protocol: "all", ports: "all", addresses: ["0.0.0.0/0", "::/0"] }],
    },
  });
  b.add({
    kind: "server.firewall",
    id: "2",
    name: "fw-default",
    data: {
      status: "succeeded",
      pendingChanges: 0,
      vmIds: ["63e1-971a-654f-6bac", "84d5-9ee1-35a0-6041"],
      inbound: [
        { protocol: "tcp", ports: [[22, 22]], addresses: ["0.0.0.0/0"] },
        { protocol: "tcp", ports: [[3306, 3306], [6379, 6379]], addresses: ["0.0.0.0/0"] },
        { protocol: "icmp", ports: "all", addresses: ["0.0.0.0/0"] },
      ],
      outbound: [{ protocol: "all", ports: "all", addresses: ["0.0.0.0/0"] }],
    },
  });
  b.add({ kind: "server.ssh_key", id: "SHA256:qJ8hD3vXl0b2m9VtYcE1rWn5sKp7uA4fZgH6iO0jLxM", name: "deploy", data: { fingerprint: "SHA256:qJ8hD3vXl0b2m9VtYcE1rWn5sKp7uA4fZgH6iO0jLxM", keyType: "ssh-ed25519" } });
  b.add({ kind: "server.ssh_key", id: "SHA256:Zt4m1cN8pQ2wR7yB3vK9xL0sD5fG6hJ1aE2iU8oP3nY", name: "old-laptop", data: { fingerprint: "SHA256:Zt4m1cN8pQ2wR7yB3vK9xL0sD5fG6hJ1aE2iU8oP3nY", keyType: "ssh-rsa", bits: 1024 } });
  b.add({ kind: "server.snapshot", id: "12", name: "web-1-before-upgrade", data: { createdAt: at(-30), resourceId: "63e1-971a-654f-6bac", resourceType: "vm", sizeGb: 25, status: "complete" } });
  b.add({ kind: "server.reserved_ip", id: "203.0.113.10", name: "203.0.113.10", data: { ip: "203.0.113.10", vmId: "63e1-971a-654f-6bac", region: "tehran11", locked: false } });
  b.add({ kind: "server.reserved_ip", id: "203.0.113.40", name: "203.0.113.40", data: { ip: "203.0.113.40", vmId: null, region: "tehran11", locked: false } });

  // ---------------------------------------------------------------- CDN
  const zones: ZoneSpec[] = [
    {
      domain: "mahshid-gallery.ir",
      uuid: "123e4567-e89b-12d3-a456-426614174000",
      plan: "free",
      ddos: "none",
      minTls: "1.0",
      dnssec: false,
      wafPlanLimited: true,
      rateLimits: [{ value: "https://mahshid-gallery.ir/wp-login.php", enabled: true }],
      assigned: ["ns1.parspack.net", "ns2.parspack.net"],
      current: ["ns1.parspack.net", "ns2.parspack.net"],
      nsStatus: true,
      certDays: 62,
      records: [
        ["@", "A", "cdn-smart-caching", ["203.0.113.10"]],
        ["www", "A", "cdn-smart-caching", ["203.0.113.10"]],
        ["mail", "A", "direct", ["203.0.113.10"]],
        ["@", "MX", "", ["mail.mahshid-gallery.ir."], 10],
      ],
    },
    {
      domain: "example-shop.com",
      uuid: "123e4567-e89b-12d3-a456-426614174001",
      plan: "standard",
      rateLimits: [{ value: "https://example-shop.com/wp-login.php", enabled: true }],
      assigned: ["ns1.parspack.net", "ns2.parspack.net"],
      current: ["ns1.parspack.net", "ns2.parspack.net"],
      nsStatus: true,
      certDays: 45,
      records: [
        ["@", "A", "cdn-static-caching", ["203.0.113.10"]],
        ["mx", "A", "cdn-no-caching", ["203.0.113.50"]],
        ["@", "MX", "", ["mx.example-shop.com."], 10],
        ["@", "TXT", "", ['"v=spf1 mx include:_spf.mailhost.example ~all"']],
        ["_dmarc", "TXT", "", ['"v=DMARC1; p=none; rua=mailto:dmarc@example-shop.com"']],
        ["s1._domainkey", "TXT", "", ['"v=DKIM1; k=rsa; p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC"']],
        ["_acme-challenge", "TXT", "", ['"Xk2m9QvR7tLp4ZsW1yNc8bHd3fGj6aUe0oIi5rTqYwE"']],
      ],
    },
    {
      domain: "agency-site.net",
      uuid: "123e4567-e89b-12d3-a456-426614174002",
      plan: "premium",
      rateLimits: [{ value: "/*", enabled: true }],
      assigned: ["ns3.parspack.net", "ns4.parspack.net"],
      current: ["ns3.parspack.net", "ns4.parspack.net"],
      nsStatus: true,
      certDays: 200,
      records: [
        ["@", "A", "cdn-smart-caching", ["203.0.113.10"]],
        ["www", "CNAME", "cdn-smart-caching", ["agency-site.net."]],
        ["@", "CAA", "", ['0 issue "letsencrypt.org"']],
      ],
    },
    {
      domain: "client-portal.ir",
      uuid: "123e4567-e89b-12d3-a456-426614174003",
      plan: "professional",
      dnssec: false,
      rateLimits: [{ value: "/api/*", enabled: true }],
      assigned: ["ns1.parspack.net", "ns2.parspack.net"],
      current: ["ns1.parspack.net", "ns2.parspack.net"],
      nsStatus: true,
      certDays: 75,
      records: [
        ["@", "A", "cdn-smart-caching", ["203.0.113.10"]],
        ["app", "A", "cdn-no-caching", ["203.0.113.10"]],
        ["@", "MX", "", ["mx1.mailhost.example."], 10],
        ["@", "TXT", "", ['"v=spf1 include:_spf.mailhost.example -all"']],
        ["_dmarc", "TXT", "", ['"v=DMARC1; p=quarantine; rua=mailto:dmarc@client-portal.ir"']],
        ["mh._domainkey", "CNAME", "", ["mh._domainkey.mailhost.example."]],
      ],
    },
  ];

  for (const z of zones) {
    const records: DnsRecordData[] = z.records.map(([host, type, proxy, values, priority]) => ({
      zone: z.domain,
      host,
      fqdn: host === "@" ? z.domain : `${host}.${z.domain}`,
      type,
      ttl: 3600,
      proxy,
      proxied: proxy !== "direct" && proxy !== "",
      values: values.map((content) => ({ content: type === "TXT" ? content.replace(/^"|"$/g, "") : content, disabled: false, ...(priority !== undefined ? { priority } : {}) })),
    }));
    const data: ZoneData = {
      uuid: z.uuid,
      status: "active",
      plan: z.plan,
      expireAt: at(z.plan === "free" ? 3650 : 120),
      service: ok({ proxy: true, nsStatus: z.nsStatus, billingCycle: "monthly", remainingDays: z.plan === "free" ? 3650 : 120 }),
      dnssec: ok({ enabled: z.dnssec ?? true }),
      ddos: ok({ action: z.ddos ?? "js", trustTime: 3600, banTime: 900 }),
      hsts: ok({ enabled: z.hsts ?? true, maxAge: 31_536_000 }),
      minTls: ok(z.minTls ?? "1.2"),
      httpsRedirect: ok({ enabled: z.https ?? true }),
      upstream: ok({ type: z.upstream ?? "https" }),
      rateLimits: ok((z.rateLimits ?? []).map((r, i) => ({ id: `rl${i + 1}`, name: `Rule ${i + 1}`, value: r.value, enabled: r.enabled, challenge: "captcha" }))),
      accessRules: ok([]),
      ipReputation: ok({ enabled: true }),
      waf: z.wafPlanLimited ? { ok: false, gap: planLimit("cdn_index_modsec_rules", z.domain) } : ok({ standards: [{ id: "owasp", name: "OWASP CRS", selected: true }], customs: [] }),
      nameservers: ok({ assigned: z.assigned, current: z.current }),
      certificates: ok([{ domain: z.domain, status: "ok", type: "letsencrypt", expiresAt: at(z.certDays), active: true }]),
      cache: ok({ developerMode: false, maintenanceMode: false, cacheRule: "cdn-smart-caching", edgeCacheTtl: 3600 }),
      traffic: ok({ usedBytes: 12_884_901_888, limitBytes: 53_687_091_200 }),
      dns: ok({ recordSets: records.length }),
    };
    const zoneKey = b.add({ kind: "cdn.zone", id: z.domain, name: z.domain, data });
    if (z.wafPlanLimited) b.gap("cdn", planLimit("cdn_index_modsec_rules", z.domain));
    for (const r of records) b.add({ kind: "cdn.dns_record", id: `${z.domain}/${r.host}/${r.type}`, name: `${r.fqdn} ${r.type}`, parent: zoneKey, data: r });
  }

  // ---------------------------------------------------------------- SSL
  const order = (id: string, domain: string, o: { status: string; state: "issued" | "pending" | "expired" | "inactive"; known?: boolean; paid: boolean; created: number; expires?: number; sans?: string[] }): void => {
    b.add({
      kind: "ssl.order",
      id,
      name: domain,
      data: {
        domain,
        sans: (o.sans ?? []).map((name) => ({ name, isIp: false })),
        wildcard: false,
        rawStatus: o.status,
        state: o.state,
        statusKnown: o.known ?? true,
        paid: o.paid,
        productGroup: "DV",
        createdAt: at(o.created),
        ...(o.expires !== undefined ? { expiresAt: at(o.expires) } : {}),
      },
    });
  };
  order("07e0-32ff-f210-b126", "mahashid-gallery.ir", { status: "first", state: "pending", paid: true, created: -12, sans: ["www.mahashid-gallery.ir"] });
  order("08f1-7d77-a321-c237", "example-shop.com", { status: "active", state: "issued", paid: true, created: -345, expires: 90 });
  order("09a2-8e88-b432-d348", "agency-site.net", { status: "active", state: "issued", paid: true, created: -165, expires: 200 });
  order("0ab3-9f99-c543-e459", "old-client.com", { status: "on_hold", state: "pending", known: false, paid: false, created: -30 });
  order("0bc4-a0aa-d654-f56a", "client-portal.ir", { status: "processing", state: "pending", paid: true, created: -1 });

  // ---------------------------------------------------------------- Domains
  const domain = (
    name: string,
    hashId: string,
    o: { expires: number; locked: boolean; ns: string[]; whois?: boolean; status?: string },
  ): void => {
    b.add({
      kind: "domain.domain",
      id: name,
      name,
      data: {
        hashId,
        status: o.status ?? "Active",
        regType: "Register",
        registeredAt: at(-700),
        expiresAt: at(o.expires),
        paymentStatus: "Paid",
        retryable: false,
        transferFailReason: null,
        tld: name.split(".").pop()!,
        details: ok({ locked: o.locked, cdnNameservers: ["ns1.parspack.net", "ns2.parspack.net"], hostNameservers: ["ns1.parspack.co", "ns2.parspack.co"] }),
        nameservers: ok(o.ns),
        whoisProtection: ok(o.whois ?? true),
      },
    });
  };
  domain("mahshid-gallery.ir", "aBc12XyZ9pQm", { expires: 300, locked: false, ns: ["ns1.parspack.net", "ns2.parspack.net"] });
  domain("example-shop.com", "dEf34UvW2nRs", { expires: 20, locked: true, ns: ["ns1.parspack.net", "ns2.parspack.net"] });
  domain("agency-site.net", "gHi56StU3oTu", { expires: 140, locked: true, ns: ["ns3.parspack.net", "ns4.parspack.net"] });
  domain("client-portal.ir", "jKl78QrS4pVw", { expires: 180, locked: false, ns: ["ns1.parspack.net", "ns2.parspack.net"] });
  domain("old-client.com", "mNo90OpQ5qXy", { expires: 45, locked: true, ns: ["ns1.oldhost.example", "ns2.oldhost.example"] });
  domain("side-project.ir", "pQr12MnO6rZa", { expires: 250, locked: false, ns: ["ns1.parspack.co", "ns2.parspack.co"] });

  return b.build(["server", "cdn", "ssl", "domain"], new Date(now).toISOString());
}
