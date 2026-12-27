/** parspack cdn …: zones, DNS, DDoS, SSL/TLS, cache, rules, load balancers. */
import { DNS_PROXY, DNS_TTLS, DNS_TYPES, resolveZone, upsertDnsRecord, type DryRunRequest } from "@parspack/core";
import type { Command } from "commander";
import { EXIT, usageError } from "../errors.js";
import { renderKeyValue } from "../output.js";
import { QUOTES } from "../quotes.js";
import { Stop, unwrap, type Runtime } from "../runtime.js";
import { CDN_CERT_COLUMNS, certificateSummary, DNS_COLUMNS, flattenDns, LB_COLUMNS, RULE_COLUMNS, ZONE_COLUMNS } from "../views.js";
import { action, bool, choiceOption, collect, group, int, parseValue, readJsonData, sub, type CliContext } from "./common.js";

const isObj = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

async function zoneOf(rt: Runtime, input: string): Promise<{ id: string; label: string }> {
  const z = await rt.resolve(resolveZone, input);
  return { id: z.id, label: z.label };
}

/** Run several read-only calls; in dry-run print all planned requests and stop. */
async function readMany(rt: Runtime, calls: [key: string, op: string, args: Record<string, unknown>][]): Promise<Record<string, unknown>> {
  const planned: DryRunRequest[] = [];
  const out: Record<string, unknown> = {};
  for (const [key, op, args] of calls) {
    const res = await rt.execute(op, args);
    if (res.dryRun) planned.push(res.dryRun);
    else out[key] = unwrap(res.data);
  }
  if (planned.length > 0) {
    rt.printDryRun(planned);
    throw new Stop(EXIT.OK);
  }
  return out;
}

/** --data JSON merged under the explicit options (explicit options win). */
async function withData(rt: Runtime, opts: Record<string, any>, explicit: Record<string, unknown>): Promise<Record<string, unknown>> {
  const base = opts.data ? await readJsonData(rt.io, opts.data) : {};
  if (!isObj(base)) throw usageError("--data must be a JSON object.");
  const clean = Object.fromEntries(Object.entries(explicit).filter(([, v]) => v !== undefined));
  return { ...base, ...clean };
}

/**
 * Rule conditions: each --when is one AND group ("field op value and field op value");
 * several --when are ORed. Operation "list" takes a comma-separated value.
 */
export function parseWhen(groups: readonly string[]): Record<string, unknown>[][] {
  return groups.map((g) => {
    const items = g.split(/\s+and\s+/i).map((part) => {
      const m = /^\s*([a-z_]+)\s+([a-z_]+)\s+(.+?)\s*$/i.exec(part);
      if (!m) throw usageError(`Invalid condition "${part}": expected "<field> <operation> <value>", e.g. "country_code equals 105" or "full_url contains /api".`);
      const [, field, operation, raw] = m as unknown as [string, string, string, string];
      const unquoted = raw.replace(/^(['"])(.*)\1$/, "$2");
      const value = operation.toLowerCase() === "list" ? unquoted.split(",").map((v) => parseValue(v.trim())) : parseValue(unquoted);
      return { field: field.toLowerCase(), operation: operation.toLowerCase(), value };
    });
    return items;
  });
}

/** "100/10s" -> {requests: 100, interval: 10, type: "second"}. */
export function parseRate(spec: string, name: string): { requests: number; interval: number; type: string } {
  const m = /^(\d+)\s*\/\s*(\d*)\s*(s|sec|second|m|min|minute|h|hour|d|day)s?$/i.exec(spec.trim());
  if (!m) throw usageError(`${name} must look like 100/10s, 600/1m, 5000/1h or 20000/1d, got "${spec}".`);
  const unit = m[3]!.toLowerCase()[0]!;
  const type = { s: "second", m: "minute", h: "hour", d: "day" }[unit as "s" | "m" | "h" | "d"];
  const interval = m[2] ? Number(m[2]) : 1;
  if (type === "second" && interval < 10) throw usageError(`${name}: intervals in seconds must be at least 10s.`);
  return { requests: Number(m[1]), interval, type };
}

/** "1.2.3.4", "web-1=1.2.3.4:80:443", "1.2.3.4:8080" with an optional ",weight". */
export function parseLbServer(spec: string, index: number, group: "primary" | "backup"): Record<string, unknown> {
  const [main, weight] = spec.split(",");
  const [name, rest] = main!.includes("=") ? (main!.split("=", 2) as [string, string]) : [`server-${index + 1}`, main!];
  const [ip, http, https] = rest.split(":");
  if (!ip) throw usageError(`Invalid --server "${spec}".`);
  return {
    name,
    ip,
    http_port: http ? int(http, "--server http port", { min: 1, max: 65535 }) : 80,
    https_port: https ? int(https, "--server https port", { min: 1, max: 65535 }) : 443,
    weight: weight ? int(weight, "--server weight", { min: 0 }) : 10,
    group,
    active: true,
  };
}

function recordFromOptions(content: string, opts: Record<string, any>): Record<string, unknown> {
  return {
    content,
    ...(opts.priority !== undefined ? { priority: int(opts.priority, "--priority", { min: 0 }) } : {}),
    ...(opts.port !== undefined ? { port: int(opts.port, "--port", { min: 1, max: 65535 }) } : {}),
    ...(opts.weight !== undefined ? { weight: int(opts.weight, "--weight", { min: 0 }) } : {}),
    ...(opts.tag !== undefined ? { tag: opts.tag, flags: 0 } : {}),
  };
}

const ttlOption = () => choiceOption("--ttl <seconds>", "record TTL", DNS_TTLS);
const proxyOption = () => choiceOption("--proxy <mode>", "direct or a CDN caching mode", DNS_PROXY);
const typeArg = (t: string): string => {
  const up = t.toUpperCase();
  if (!DNS_TYPES.includes(up)) throw usageError(`DNS type must be one of ${DNS_TYPES.join(", ")}, got "${t}".`);
  return up;
};

interface RuleKind {
  cmd: string;
  title: string;
  list: string;
  remove: string;
  idParam: string;
}

const RULE_KINDS: RuleKind[] = [
  { cmd: "origin", title: "Origin rules (send matching requests to another upstream, port or load balancer)", list: "cdn_index_origin_rules", remove: "cdn_delete_origin_rule", idParam: "origin_rule" },
  { cmd: "page", title: "Page rules (cache, firewall, redirects and headers per URL pattern)", list: "cdn_index_page_rules", remove: "cdn_destroy_page_rule", idParam: "page_rule" },
  { cmd: "transform", title: "Transform rules (add, change or remove request/response headers)", list: "cdn_index_transform_rules", remove: "cdn_delete_transform_rule", idParam: "transform_rule" },
  { cmd: "rate-limit", title: "Rate-limit rules", list: "cdn_index_rate_limit_rule", remove: "cdn_delete_rate_limit_rule", idParam: "rate_limit_rule_id" },
];

export function registerCdn(cli: CliContext, program: Command): void {
  const cdn = group(cli, program, "cdn", "CDN: zones, DNS, DDoS, SSL/TLS, cache, rules, load balancers (zones by domain or uuid)");

  // ---------------------------------------------------------------- zone
  const zone = group(cli, cdn, "zone", "CDN zones");
  sub(cli, zone, "list", "List CDN zones", ["parspack cdn zone list", "parspack cdn zone list -o json --query '[*].domain'"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("cdn_get_service_list");
      rt.print(items, { columns: ZONE_COLUMNS, emptyText: "No CDN zones." });
    }),
  );
  sub(cli, zone, "show <zone>", "Show a zone and its name servers", ["parspack cdn zone show example.com"]).action(
    action(cli, async (rt, [input]) => {
      const z = await zoneOf(rt, input);
      const data = await readMany(rt, [
        ["zone", "cdn_get_service", { zone_uuid: z.id }],
        ["ns_records", "cdn_get_ns_records", { zone_uuid: z.id }],
      ]);
      rt.print({ ...(isObj(data.zone) ? data.zone : { zone: data.zone }), ns_records: data.ns_records });
    }),
  );
  sub(cli, zone, "create <domain>", "Order a CDN zone (billable unless --plan free)", [
    "parspack cdn zone create example.com --plan free",
    "parspack cdn zone create example.com --plan standard --billing-cycle monthly --record 'A @ 203.0.113.10' --record 'CNAME www example.com'",
  ])
    .addOption(choiceOption("--plan <plan>", "CDN plan", ["free", "standard", "premium", "professional"]).makeOptionMandatory())
    .addOption(choiceOption("--billing-cycle <cycle>", "billing cycle (free for the free plan)", ["free", "monthly", "quarterly", "semiannually", "annually"]))
    .option("--record <'TYPE HOST VALUE'>", "initial DNS record (repeatable)", collect, [])
    .option("--promotion-code <code>", "promotion code")
    .action(
      action(cli, async (rt, [domain], opts) => {
        const records = (opts.record as string[]).map((r) => {
          const [type, host, ...value] = r.trim().split(/\s+/);
          if (!type || !host || value.length === 0) throw usageError(`--record must be "TYPE HOST VALUE", got "${r}".`);
          return { type: typeArg(type), host, ttl: 120, proxy: "direct", records: [{ content: value.join(" ") }] };
        });
        const args = {
          domain,
          plan: opts.plan,
          billing_cycle: opts.billingCycle ?? (opts.plan === "free" ? "free" : "monthly"),
          records,
          ...(opts.promotionCode ? { promotion_code: opts.promotionCode } : {}),
        };
        const res = await rt.run("cdn_order", args, { target: domain, targetKind: "zone", ...(QUOTES.cdn_order ? { quote: QUOTES.cdn_order } : {}) });
        if (res) rt.printWrite(`CDN zone ${domain} ordered; point the domain to the name servers shown`, res);
      }),
    );
  sub(cli, zone, "delete <zone>", "Delete a CDN zone (destructive: type the domain to confirm)", ["parspack cdn zone delete example.com"]).action(
    action(cli, async (rt, [input]) => {
      const z = await zoneOf(rt, input);
      const res = await rt.run("cdn_destroy_service", { zone_uuid: z.id }, { target: z.label, targetKind: "zone" });
      if (res) rt.printWrite(`CDN zone ${z.label} deleted`, res);
    }),
  );

  // ----------------------------------------------------------------- dns
  const dns = group(cli, cdn, "dns", "DNS records of a CDN zone");
  sub(cli, dns, "list <zone>", "List DNS records (one row per value)", ["parspack cdn dns list example.com", "parspack cdn dns list example.com --type A -o json"])
    .option("--type <type>", "only this record type")
    .option("--host <host>", "only this host (@ for the apex)")
    .action(
      action(cli, async (rt, [input], opts) => {
        const z = await zoneOf(rt, input);
        let { items } = await rt.list("cdn_index_dns_record", { zone_uuid: z.id });
        if (opts.type) items = items.filter((r: any) => String(r?.type ?? "").toUpperCase() === String(opts.type).toUpperCase());
        if (opts.host) items = items.filter((r: any) => String(r?.host ?? "").toLowerCase() === String(opts.host).toLowerCase());
        if (rt.format === "table" && !rt.opts.query) rt.print(flattenDns(items), { columns: DNS_COLUMNS, emptyText: "No DNS records." });
        else rt.print(items);
      }),
    );
  const recordOptions = (cmd: Command): Command =>
    cmd
      .addOption(ttlOption())
      .addOption(proxyOption())
      .option("--priority <n>", "priority (MX, SRV)")
      .option("--port <n>", "port (SRV)")
      .option("--weight <n>", "weight (SRV)")
      .addOption(choiceOption("--tag <tag>", "tag (CAA)", ["issue", "issuewild", "iodef"]));
  recordOptions(
    sub(cli, dns, "add <zone> <host> <type> <value>", "Add a DNS record (an existing host+type gets the value added)", [
      "parspack cdn dns add example.com www A 203.0.113.10 --proxy cdn-smart-caching",
      "parspack cdn dns add example.com @ MX mail.example.com --priority 10",
    ]),
  ).action(
    action(cli, async (rt, [input, host, type, value], opts) => {
      const z = await zoneOf(rt, input);
      const res = await rt.run("cdn_store_dns_record", {
        zone_uuid: z.id,
        host,
        type: typeArg(type),
        ttl: opts.ttl !== undefined ? Number(opts.ttl) : 120,
        proxy: opts.proxy ?? "direct",
        record: recordFromOptions(value, opts),
      });
      if (res) rt.printWrite(`${typeArg(type)} record ${host} → ${value} added to ${z.label}`, res);
    }),
  );
  recordOptions(
    sub(cli, dns, "upsert <zone> <host> <type> <values...>", "Create or replace the values of host+type (idempotent; --append keeps existing values)", [
      "parspack cdn dns upsert example.com www A 203.0.113.10 203.0.113.11",
      "parspack cdn dns upsert example.com @ TXT 'v=spf1 include:_spf.example.net ~all' --append",
      "parspack cdn dns upsert example.com api CNAME lb.example.net --dry-run",
    ]),
  )
    .option("--append", "add the values to the existing ones instead of replacing them")
    .action(
      action(cli, async (rt, [input, host, type, values], opts) => {
        const records = (values as string[]).map((v) => recordFromOptions(v, opts));
        // Dry run: the zone lookup and the current-record list (GETs) run for
        // real, so the preview shows the exact create/update/delete requests.
        const out = await upsertDnsRecord(rt.lookupCtx, {
          zone: input,
          host,
          type: typeArg(type),
          records,
          ...(opts.ttl !== undefined ? { ttl: Number(opts.ttl) } : {}),
          ...(opts.proxy ? { proxy: opts.proxy } : {}),
          mode: opts.append ? "append" : "replace",
        });
        const result = rt.outcome(out, rt.dryRun ? `Dry run: could not look up the zone or its current records, so nothing can be previewed. ` : "");
        const failed = out.status === "ok" && Boolean(out.failed);
        if (rt.format === "table" && !rt.opts.query) {
          const mark = result.dry_run ? rt.colors.yellow("DRY RUN, would be") : failed ? rt.colors.red("✗") : rt.colors.green("✓");
          rt.io.stdout.write(`${mark} ${String(result.action ?? "done")}: ${typeArg(type)} ${host} in ${input}\n`);
          const { steps, planned_requests, ...summary } = result;
          rt.io.stdout.write(`${renderKeyValue(summary, { colors: rt.colors })}\n`);
          if (failed) for (const s of steps as any[]) if (!s.ok) rt.warn(`${s.operation}: ${s.error}`);
          if (planned_requests) rt.printDryRun(planned_requests);
        } else rt.print(result);
        if (failed) throw new Stop(EXIT.API);
      }),
    );
  sub(cli, dns, "delete <zone> <host> <type>", "Delete DNS records of host+type (all values, or one with --value; destructive)", [
    "parspack cdn dns delete example.com old A",
    "parspack cdn dns delete example.com www A --value 203.0.113.11",
  ])
    .option("--value <content>", "delete only the record with this value")
    .action(
      action(cli, async (rt, [input, host, type], opts) => {
        const z = await zoneOf(rt, input);
        const t = typeArg(type);
        const res = await rt.run(
          "cdn_delete_dns_record",
          { zone_uuid: z.id, host, type: t, ...(opts.value ? { record: { content: opts.value } } : {}) },
          { target: host, targetKind: `${t} record on ${z.label}, host` },
        );
        if (res) rt.printWrite(`${t} ${host}${opts.value ? ` ${opts.value}` : ""} deleted from ${z.label}`, res);
      }),
    );

  // ---------------------------------------------------------------- ddos
  const ddos = group(cli, cdn, "ddos", "DDoS protection mode");
  sub(cli, ddos, "show <zone>", "Show the DDoS action", ["parspack cdn ddos show example.com"]).action(
    action(cli, async (rt, [input]) => {
      const z = await zoneOf(rt, input);
      const data = await readMany(rt, [["ddos", "cdn_index_ddos_action", { zone_uuid: z.id }]]);
      rt.print(data.ddos);
    }),
  );
  sub(cli, ddos, "set <zone> <action>", "Set the DDoS action: none, js, recaptcha or block", ["parspack cdn ddos set example.com js", "parspack cdn ddos set example.com recaptcha --trust-time 7200 --ban-time 900"])
    .option("--trust-time <seconds>", "how long a passed client is trusted", "3600")
    .option("--ban-time <seconds>", "how long a failed client is banned", "900")
    .action(
      action(cli, async (rt, [input, mode], opts) => {
        if (!["none", "js", "recaptcha", "block"].includes(mode)) throw usageError(`action must be none, js, recaptcha or block, got "${mode}".`);
        const z = await zoneOf(rt, input);
        const res = await rt.run("cdn_update_ddos_action", {
          zone_uuid: z.id,
          action: mode,
          trust_time: int(opts.trustTime, "--trust-time", { min: 0, max: 86400 }),
          ban_time: int(opts.banTime, "--ban-time", { min: 0, max: 86400 }),
        });
        if (res) rt.printWrite(`DDoS action of ${z.label} set to ${mode}`, res);
      }),
    );

  // ----------------------------------------------------------------- ssl
  const ssl = group(cli, cdn, "ssl", "Edge SSL/TLS: certificates, minimum TLS version, HSTS");
  sub(cli, ssl, "show <zone>", "Show certificates (type, status, expiry, active, domains), minimum TLS version and HSTS", [
    "parspack cdn ssl show example.com",
    "parspack cdn ssl show example.com -o json",
  ]).action(
    action(cli, async (rt, [input]) => {
      const z = await zoneOf(rt, input);
      const data = await readMany(rt, [
        ["certificates", "cdn_index_ssl_certificate", { zone_uuid: z.id }],
        ["min_tls_version", "cdn_index_min_tls_version", { zone_uuid: z.id }],
        ["hsts", "cdn_index_hsts", { zone_uuid: z.id }],
      ]);
      if (rt.format !== "table" || rt.opts.query) {
        // json / yaml / raw: the full objects (private keys already redacted unless --show-secrets).
        rt.print(data);
        return;
      }
      // Table: a summary per certificate, never the certificate blobs.
      const certs = Array.isArray(data.certificates) ? data.certificates : data.certificates ? [data.certificates] : [];
      rt.io.stdout.write(`${rt.colors.bold("Certificates")}\n`);
      rt.print(certs.map(certificateSummary), { columns: CDN_CERT_COLUMNS, emptyText: "No edge certificates." });
      rt.io.stdout.write("\n");
      rt.print({ min_tls_version: data.min_tls_version, hsts: data.hsts });
    }),
  );
  sub(cli, ssl, "set-min-tls <zone> <version>", "Set the minimum TLS version (1.0, 1.1, 1.2 or 1.3)", ["parspack cdn ssl set-min-tls example.com 1.2"]).action(
    action(cli, async (rt, [input, version]) => {
      if (!["1.0", "1.1", "1.2", "1.3"].includes(version)) throw usageError(`version must be 1.0, 1.1, 1.2 or 1.3, got "${version}".`);
      const z = await zoneOf(rt, input);
      const res = await rt.run("cdn_update_min_tls_version", { zone_uuid: z.id, min_tls_version: version });
      if (res) rt.printWrite(`Minimum TLS version of ${z.label} set to ${version}`, res);
    }),
  );
  sub(cli, ssl, "hsts <zone> <on|off>", "Turn HSTS on or off", ["parspack cdn ssl hsts example.com on --max-age 31536000", "parspack cdn ssl hsts example.com off"])
    .option("--max-age <seconds>", "HSTS max-age", "31536000")
    .action(
      action(cli, async (rt, [input, state], opts) => {
        const enabled = bool(state, "state");
        const z = await zoneOf(rt, input);
        const res = await rt.run("cdn_update_hsts", { zone_uuid: z.id, enabled, max_age: int(opts.maxAge, "--max-age", { min: 0, max: 31536000 }) });
        if (res) rt.printWrite(`HSTS ${enabled ? "enabled" : "disabled"} on ${z.label}`, res);
      }),
    );

  // --------------------------------------------------------------- cache
  const cache = group(cli, cdn, "cache", "Edge cache");
  sub(cli, cache, "settings <zone>", "Show cache settings", ["parspack cdn cache settings example.com"]).action(
    action(cli, async (rt, [input]) => {
      const z = await zoneOf(rt, input);
      const data = await readMany(rt, [["settings", "cdn_index_cache_settings", { zone_uuid: z.id }]]);
      rt.print(data.settings);
    }),
  );
  sub(cli, cache, "purge <zone>", "Purge the whole edge cache of a zone (destructive: type the domain)", ["parspack cdn cache purge example.com", "parspack cdn cache purge example.com --yes --allow-destructive"]).action(
    action(cli, async (rt, [input]) => {
      const z = await zoneOf(rt, input);
      const res = await rt.run("cdn_destroy_cache", { zone_uuid: z.id }, { target: z.label, targetKind: "zone" });
      if (res) rt.printWrite(`Cache of ${z.label} purged`, res);
    }),
  );
  sub(cli, cache, "set-rule <zone> <rule>", "Set the cache rule: cdn-no-caching, cdn-static-caching, cdn-smart-caching or cdn-always-caching", [
    "parspack cdn cache set-rule example.com cdn-smart-caching",
  ]).action(
    action(cli, async (rt, [input, rule]) => {
      const rules = ["cdn-no-caching", "cdn-static-caching", "cdn-smart-caching", "cdn-always-caching"];
      if (!rules.includes(rule)) throw usageError(`rule must be one of ${rules.join(", ")}, got "${rule}".`);
      const z = await zoneOf(rt, input);
      const res = await rt.run("cdn_update_cache_rule", { zone_uuid: z.id, cache_rule: rule });
      if (res) rt.printWrite(`Cache rule of ${z.label} set to ${rule}`, res);
    }),
  );
  sub(cli, cache, "set-ttl <zone> <seconds>", "Set the edge cache TTL", ["parspack cdn cache set-ttl example.com 3600"]).action(
    action(cli, async (rt, [input, seconds]) => {
      const ttl = int(seconds, "seconds");
      if (!DNS_TTLS.includes(ttl)) throw usageError(`TTL must be one of ${DNS_TTLS.join(", ")}.`);
      const z = await zoneOf(rt, input);
      const res = await rt.run("cdn_update_cache_ttl", { zone_uuid: z.id, edge_cache_ttl: ttl });
      if (res) rt.printWrite(`Edge cache TTL of ${z.label} set to ${ttl}s`, res);
    }),
  );

  // --------------------------------------------------------------- rules
  const rule = group(cli, cdn, "rule", "Origin, page, transform and rate-limit rules");
  for (const kind of RULE_KINDS) {
    const g = group(cli, rule, kind.cmd, kind.title);
    sub(cli, g, "list <zone>", `List ${kind.cmd} rules`, [`parspack cdn rule ${kind.cmd} list example.com`]).action(
      action(cli, async (rt, [input]) => {
        const z = await zoneOf(rt, input);
        const { items } = await rt.list(kind.list, { zone_uuid: z.id });
        rt.print(items, { columns: RULE_COLUMNS, emptyText: `No ${kind.cmd} rules.` });
      }),
    );
    sub(cli, g, "delete <zone> <rule-id>", `Delete a ${kind.cmd} rule (destructive)`, [`parspack cdn rule ${kind.cmd} delete example.com 12`]).action(
      action(cli, async (rt, [input, id]) => {
        const z = await zoneOf(rt, input);
        const res = await rt.run(kind.remove, { zone_uuid: z.id, [kind.idParam]: id }, { target: String(id), targetKind: `${kind.cmd} rule on ${z.label}, id` });
        if (res) rt.printWrite(`${kind.cmd} rule ${id} deleted from ${z.label}`, res);
      }),
    );
  }
  const whenHelp = 'condition group "<field> <operation> <value> [and …]" (repeatable; groups are ORed). Fields: full_url, country_code, user_agent; operations: equals, contains, list, from_list';
  const dataHelp = "extra JSON fields (inline, @file or -); explicit options win";

  sub(cli, rule.commands.find((c) => c.name() === "origin")!, "add <zone>", "Add an origin rule", [
    "parspack cdn rule origin add example.com --name api --upstream-ip 203.0.113.20 --when 'full_url contains /api'",
    "parspack cdn rule origin add example.com --name iran --port 8080 --when 'country_code equals 105'",
  ])
    .requiredOption("--name <name>", "rule name")
    .option("--upstream-ip <ip>", "send matching requests to this upstream")
    .option("--port <port>", "send matching requests to this origin port")
    .option("--load-balance <id>", "send matching requests to this load balancer")
    .option("--when <condition>", whenHelp, collect, [])
    .option("-d, --data <json>", dataHelp)
    .action(
      action(cli, async (rt, [input], opts) => {
        const targets = [opts.upstreamIp, opts.port, opts.loadBalance].filter((v) => v !== undefined);
        if (targets.length > 1) throw usageError("Pass only one of --upstream-ip, --port and --load-balance.");
        const body = await withData(rt, opts, {
          name: opts.name,
          ...(opts.upstreamIp ? { type: "upstream", upstream_ip: opts.upstreamIp } : {}),
          ...(opts.port ? { type: "port", port: int(opts.port, "--port", { min: 1, max: 65535 }) } : {}),
          ...(opts.loadBalance ? { type: "load_balance", load_balance_id: opts.loadBalance } : {}),
          ...(opts.when.length > 0 ? { rule_items: parseWhen(opts.when) } : {}),
        });
        if (!body.rule_items) throw usageError("Pass at least one --when condition (or rule_items in --data).");
        const z = await zoneOf(rt, input);
        const res = await rt.run("cdn_store_origin_rule", { zone_uuid: z.id, ...body });
        if (res) rt.printWrite(`Origin rule ${opts.name} added to ${z.label}`, res);
      }),
    );

  sub(cli, rule.commands.find((c) => c.name() === "page")!, "add <zone>", "Add a page rule for a URL pattern", [
    "parspack cdn rule page add example.com --name assets --match 'example.com/assets/*' --cache-policy cdn-always-caching --cache-ttl 86400",
    "parspack cdn rule page add example.com --name old --match 'example.com/old/*' --redirect 301:https://example.com/new",
  ])
    .requiredOption("--name <name>", "rule name")
    .requiredOption("--match <pattern>", "URL pattern (or user agent with --type user_agent)")
    .addOption(choiceOption("--type <type>", "what --match is compared with", ["url", "user_agent"]))
    .addOption(choiceOption("--operator <op>", "how --match is compared", ["pattern", "equals", "not_equals", "contains", "not_contains"]))
    .addOption(choiceOption("--cache-policy <policy>", "cache policy for matching requests", DNS_PROXY))
    .option("--cache-ttl <seconds>", "cache TTL for matching requests")
    .option("--no-firewall", "turn the firewall off for matching requests")
    .option("--redirect <code:url>", "redirect, e.g. 301:https://example.com/new")
    .option("-d, --data <json>", dataHelp)
    .action(
      action(cli, async (rt, [input], opts) => {
        let redirect: Record<string, unknown> | undefined;
        if (opts.redirect) {
          const m = /^(301|302):(.+)$/.exec(opts.redirect);
          if (!m) throw usageError("--redirect must look like 301:https://example.com/new");
          redirect = { http_code: Number(m[1]), url: m[2] };
        }
        const body = await withData(rt, opts, {
          name: opts.name,
          value: opts.match,
          firewall_status: opts.firewall !== false,
          type: opts.type,
          operator: opts.operator,
          cache_policy: opts.cachePolicy,
          cache_ttl: opts.cacheTtl !== undefined ? int(opts.cacheTtl, "--cache-ttl", { min: 0, max: 86400 }) : undefined,
          url_redirection: redirect,
        });
        const z = await zoneOf(rt, input);
        const res = await rt.run("cdn_store_page_rule", { zone_uuid: z.id, ...body });
        if (res) rt.printWrite(`Page rule ${opts.name} added to ${z.label}`, res);
      }),
    );

  sub(cli, rule.commands.find((c) => c.name() === "transform")!, "add <zone>", "Add a transform rule that changes headers", [
    "parspack cdn rule transform add example.com --name hsts --when 'full_url contains example.com' --set-response-header 'Strict-Transport-Security=max-age=31536000'",
    "parspack cdn rule transform add example.com --name strip --when 'user_agent contains bot' --remove-request-header Cookie",
  ])
    .requiredOption("--name <name>", "rule name")
    .option("--when <condition>", whenHelp, collect, [])
    .option("--set-request-header <name=value>", "set a request header (repeatable)", collect, [])
    .option("--remove-request-header <name>", "remove a request header (repeatable)", collect, [])
    .option("--set-response-header <name=value>", "set a response header (repeatable)", collect, [])
    .option("--remove-response-header <name>", "remove a response header (repeatable)", collect, [])
    .option("-d, --data <json>", dataHelp)
    .action(
      action(cli, async (rt, [input], opts) => {
        const set = (pairs: string[]) =>
          pairs.map((p) => {
            const i = p.indexOf("=");
            if (i <= 0) throw usageError(`Header must be name=value, got "${p}".`);
            return { header_name: p.slice(0, i), header_value: p.slice(i + 1), action: "modify" };
          });
        const del = (names: string[]) => names.map((n) => ({ header_name: n, action: "delete" }));
        const request = [...set(opts.setRequestHeader), ...del(opts.removeRequestHeader)];
        const response = [...set(opts.setResponseHeader), ...del(opts.removeResponseHeader)];
        const body = await withData(rt, opts, {
          name: opts.name,
          ...(request.length + response.length > 0 ? { transform_rule_values: { request_headers: request, response_headers: response } } : {}),
          ...(opts.when.length > 0 ? { rule_items: parseWhen(opts.when) } : {}),
        });
        if (!body.rule_items) throw usageError("Pass at least one --when condition (or rule_items in --data).");
        if (!body.transform_rule_values) throw usageError("Pass at least one header option (or transform_rule_values in --data).");
        const z = await zoneOf(rt, input);
        const res = await rt.run("cdn_store_transform_rule", { zone_uuid: z.id, ...body });
        if (res) rt.printWrite(`Transform rule ${opts.name} added to ${z.label}`, res);
      }),
    );

  sub(cli, rule.commands.find((c) => c.name() === "rate-limit")!, "add <zone>", "Add a rate-limit rule", [
    "parspack cdn rule rate-limit add example.com --name login --match 'example.com/login' --limit 20/1m --burst 100/10m --challenge captcha",
  ])
    .requiredOption("--name <name>", "rule name")
    .requiredOption("--match <pattern>", "URL pattern without scheme, starting with the zone domain")
    .requiredOption("--limit <n/interval>", "static limit, e.g. 100/10s, 600/1m")
    .option("--burst <n/interval>", "dynamic limit (defaults to --limit)")
    .addOption(choiceOption("--challenge <mode>", "what to do over the limit", ["js", "block", "captcha", "allow", "bypass"]).default("block"))
    .option("--trust-time <n>", "trust time", "1")
    .option("--ban-time <n>", "attack ban time", "1")
    .option("--allow-ip <ip>", "never limit this IP (repeatable)", collect, [])
    .option("-d, --data <json>", dataHelp)
    .action(
      action(cli, async (rt, [input], opts) => {
        const s = parseRate(opts.limit, "--limit");
        const d = parseRate(opts.burst ?? opts.limit, "--burst");
        const body = await withData(rt, opts, {
          name: opts.name,
          value: opts.match,
          static_interval_type: s.type,
          static_interval: s.interval,
          static_requests: s.requests,
          dynamic_interval_type: d.type,
          dynamic_interval: d.interval,
          dynamic_requests: d.requests,
          challenge: opts.challenge,
          trust_time: int(opts.trustTime, "--trust-time", { min: 0 }),
          attack_ban_time: int(opts.banTime, "--ban-time", { min: 0 }),
          ...(opts.allowIp.length > 0 ? { white_list_ips: opts.allowIp } : {}),
        });
        const z = await zoneOf(rt, input);
        const res = await rt.run("cdn_store_rate_limit_rule", { zone_uuid: z.id, ...body });
        if (res) rt.printWrite(`Rate-limit rule ${opts.name} added to ${z.label}`, res);
      }),
    );

  // ------------------------------------------------------------------ lb
  const lb = group(cli, cdn, "lb", "CDN load balancers");
  sub(cli, lb, "list <zone>", "List load balancers", ["parspack cdn lb list example.com"]).action(
    action(cli, async (rt, [input]) => {
      const z = await zoneOf(rt, input);
      const { items } = await rt.list("cdn_index_load_balance", { zone_uuid: z.id });
      rt.print(items, { columns: LB_COLUMNS, emptyText: "No load balancers." });
    }),
  );
  sub(cli, lb, "add <zone>", "Create a load balancer (servers: [name=]ip[:http[:https]][,weight])", [
    "parspack cdn lb add example.com --name web --server 203.0.113.10 --server 203.0.113.11 --backup-server 198.51.100.5",
    "parspack cdn lb add example.com --name api --method c-hash --server api1=203.0.113.20:8080:8443,20",
  ])
    .requiredOption("--name <name>", "load balancer name")
    .option("--server <spec>", "primary server (repeatable)", collect, [])
    .option("--backup-server <spec>", "backup server (repeatable)", collect, [])
    .addOption(choiceOption("--method <method>", "balancing method", ["round_robin", "c-hash"]).default("round_robin"))
    .option("--retry-count <n>", "retries of a failed request", "3")
    .option("--fail-count <n>", "failures before a server is marked down", "3")
    .option("--recovery-time <seconds>", "time before a down server is retried", "60")
    .option("--cookie-persist <seconds>", "enable cookie persistence with this lifetime")
    .option("--disabled", "create it disabled")
    .option("-d, --data <json>", dataHelp)
    .action(
      action(cli, async (rt, [input], opts) => {
        const servers = [
          ...(opts.server as string[]).map((s, i) => parseLbServer(s, i, "primary")),
          ...(opts.backupServer as string[]).map((s, i) => parseLbServer(s, (opts.server as string[]).length + i, "backup")),
        ];
        const body = await withData(rt, opts, {
          name: opts.name,
          enabled: !opts.disabled,
          retry_count: int(opts.retryCount, "--retry-count", { min: 0 }),
          enable_cookie_persist: opts.cookiePersist !== undefined,
          server_fail_count_to_be_down: int(opts.failCount, "--fail-count", { min: 0 }),
          method: opts.method,
          down_servers_recovery_time: int(opts.recoveryTime, "--recovery-time", { min: 0 }),
          cookie_persist_expire_time: opts.cookiePersist !== undefined ? int(opts.cookiePersist, "--cookie-persist", { min: 0 }) : 3600,
          ...(servers.length > 0 ? { servers } : {}),
        });
        if (!Array.isArray(body.servers) || body.servers.length === 0) throw usageError("Pass at least one --server.");
        const z = await zoneOf(rt, input);
        const res = await rt.run("cdn_store_load_balance", { zone_uuid: z.id, ...body });
        if (res) rt.printWrite(`Load balancer ${opts.name} created on ${z.label}`, res);
      }),
    );
}
