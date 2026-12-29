/**
 * MCP prompts for common Parspack workflows. Each prompt is a user message
 * that walks the assistant through the right tools in the right order, with
 * the safety rules spelled out (read first, confirm before changes).
 */
import type { Config, Product, ResolvedToolMode } from "@parspack/core";
import { CALL_TOOL } from "./tools.js";

export interface PromptArgument {
  name: string;
  description: string;
  required?: boolean;
}

export interface PromptDefinition {
  name: string;
  title: string;
  description: string;
  arguments: PromptArgument[];
  /** Products the workflow needs; the prompt is listed only when they are enabled. */
  products: Product[];
  render(args: Record<string, string | undefined>, mode: ResolvedToolMode): string;
}

function modeNote(mode: ResolvedToolMode): string {
  return mode === "compact"
    ? `This server runs in compact mode: run each operation named below with ${CALL_TOOL} {"operation": "<name>", "arguments": {…}}; curated parspack_* tools are called directly.`
    : "Each operation named below is a tool of this server.";
}

const SAFETY =
  "Only read until I confirm. Before any change, show exactly what you will change and which tool you will call, and wait for my approval. " +
  "Risky calls (billable, destructive, or ones that can take a service offline) are not executed directly: the server answers with a preview and a " +
  "confirmation_token (prepare -> confirm). Show me that preview, the price and what cannot be undone, and stop. Only after my next message " +
  "approves it, call parspack_confirm with the token and my words; if I decline or change anything, call parspack_cancel and prepare again. " +
  "If a tool is unavailable because of the server's safety settings (read-only, destructive or billing gates), say so instead of looking for a workaround.";

export const PROMPTS: readonly PromptDefinition[] = [
  {
    name: "audit_cdn_security",
    title: "Audit my CDN security settings",
    description: "Read-only security review of one or all Parspack CDN zones: TLS, HSTS, HTTPS redirect, certificates, WAF, firewall, rate limits, DDoS, DNSSEC, origin exposure.",
    arguments: [{ name: "domain", description: "Zone domain to audit (default: every zone)." }],
    products: ["cdn"],
    render: (args, mode) =>
      [
        `Audit the security settings of my Parspack CDN ${args.domain ? `zone for ${args.domain}` : "zones (all of them)"}. This is a read-only review: change nothing.`,
        modeNote(mode),
        "",
        "Steps:",
        `1. Find the zone uuid: ${args.domain ? `parspack_find_zone {"query": "${args.domain}"}` : "cdn_get_service_list"}.`,
        "2. For each zone, read:",
        "   - TLS: cdn_index_min_tls_version (want TLS 1.2 or newer), cdn_index_hsts (enabled, max-age of at least 6 months), cdn_index_https_convertor (HTTP to HTTPS redirect on).",
        "   - Certificates: cdn_index_ssl_certificate (valid, covers the apex and www, not expiring within 30 days).",
        "   - Protection: cdn_index_ddos_action, cdn_index_ip_reputation, cdn_index_firewall_rules, cdn_index_modsec_rules (WAF), cdn_index_rate_limit_rule, cdn_get_antivirus_status.",
        "   - DNS: cdn_index_dns_sec_status, and cdn_index_dns_record: records with proxy \"direct\" on web hosts expose the origin IP.",
        "   - Activity: cdn_index_security_log and cdn_index_waf_log for recent blocked requests (a short window is enough).",
        "3. Report one table per zone: setting, current value, recommendation, severity (high / medium / low).",
        "4. End with a prioritised list of fixes, each with the tool that would apply it (for example cdn_update_min_tls_version, cdn_update_hsts, cdn_update_https_convertor). Do not apply them.",
        "",
        SAFETY,
      ].join("\n"),
  },
  {
    name: "create_vm",
    title: "Create a VM step by step",
    description: "Guided Cloud Server VM creation: pick region, size, image and SSH key, confirm the price, create, wait for it, and report the IP.",
    arguments: [
      { name: "name", description: "VM name." },
      { name: "region", description: "Preferred region (slug or city)." },
      { name: "size", description: "Preferred size slug, or a description like \"2 vCPU, 4 GB\"." },
      { name: "image", description: "Preferred OS image, e.g. Ubuntu 24.04." },
    ],
    products: ["server"],
    render: (args, mode) =>
      [
        `Help me create a new Parspack Cloud Server VM${args.name ? ` named "${args.name}"` : ""}, step by step.`,
        modeNote(mode),
        "",
        "Steps:",
        `1. Show the options: server_list_all_data_center_regions${args.region ? ` (I prefer ${args.region})` : ""}, server_list_all_vm_sizes${args.size ? ` (I want ${args.size})` : ""} with the monthly price of each, server_list_all_images${args.image ? ` (I want ${args.image})` : ""}, and server_list_all_ssh_keys. Mention server_list_all_vpcs if I have VPCs.`,
        "2. Propose one configuration (name, region, size, image, SSH key, backups yes/no) with its monthly price, and ask me to confirm. Recommend an SSH key over a password.",
        "3. After I confirm, call server_create_a_new_vm. It is a billable operation: if it is unavailable, tell me to set PARSPACK_ALLOW_BILLING=true. If it returns confirmation_required, show me the preview and its quote, and call parspack_confirm only after my explicit yes.",
        "4. Wait for it with parspack_wait_for_action using the returned action id, then show the VM with parspack_find_vm (status and public IP).",
        "5. Suggest a firewall that allows only SSH and the ports I need (server_create_a_new_firewall, server_add_vms_to_a_firewall), and ask before creating it.",
        "",
        SAFETY,
      ].join("\n"),
  },
  {
    name: "setup_dns_for_domain",
    title: "Set up DNS for a domain",
    description: "Point a domain at a server or site: find where its DNS is hosted (Parspack CDN, hosting, or elsewhere), then create or update the A / CNAME (and optionally mail) records.",
    arguments: [
      { name: "domain", description: "The domain, e.g. example.com.", required: true },
      { name: "target", description: "Where it should point: an IPv4 address or a hostname." },
      { name: "mail", description: "Mail setup to include, e.g. \"MX to mail.example.com\" (optional)." },
    ],
    products: ["cdn"],
    render: (args, mode) =>
      [
        `Set up DNS for ${args.domain ?? "my domain"}${args.target ? ` so that it points to ${args.target}` : ""}.`,
        modeNote(mode),
        "",
        "Steps:",
        `1. Find where the DNS is served. parspack_find_zone {"query": "${args.domain ?? "<domain>"}"} shows a Parspack CDN zone. If the domain is registered with Parspack, domain_list_domains and domain_get_name_servers show its current name servers.`,
        "2. If there is a CDN zone: read cdn_index_dns_record and show the current records for @ and www.",
        "   If there is no zone yet: explain that adding the domain to the CDN is an order (cdn_order, billable), that cdn_get_ns_records then gives the name servers, and that domain_update_name_servers points a Parspack-registered domain at them. Stop and ask.",
        "   If the site is on Parspack hosting instead, use hosting_list_dns_records / hosting_create_dns_records for that host.",
        `3. Propose the records: @ ${args.target && /^[\d.]+$/.test(args.target) ? `A ${args.target}` : args.target ? `CNAME/A for ${args.target}` : "A <target IP>"}, www as a CNAME to the apex (or the same A record)${args.mail ? `, plus mail: ${args.mail} (MX, and an SPF TXT record)` : ""}. Say whether to proxy through the CDN (proxy mode) and what TTL to use.`,
        "4. After I confirm, apply each record with parspack_upsert_dns_record (it creates or updates as needed), then list the records again to verify.",
        "5. Remind me that DNS changes can take up to the old TTL to propagate.",
        "",
        SAFETY,
      ].join("\n"),
  },
  {
    name: "check_hosting_backups",
    title: "Check hosting backups",
    description: "Review backups of one or all hosting services: latest backup, age, daily-backup plan, and hosts at risk.",
    arguments: [{ name: "host", description: "Host domain or id to check (default: every host)." }],
    products: ["hosting"],
    render: (args, mode) =>
      [
        `Check the backups of my Parspack hosting ${args.host ? `service ${args.host}` : "services (all of them)"}. Read-only: do not create, restore or delete anything.`,
        modeNote(mode),
        "",
        "Steps:",
        `1. List hosts with hosting_retrieve_client_hosts${args.host ? ` and pick ${args.host}` : ""}.`,
        "2. For each host, read hosting_list_backups (manual backups), hosting_list_daily_backup (daily backups) and hosting_get_host_daily_backup (whether the daily-backup plan is active).",
        "3. Report a table: host, newest backup and its age, number of backups, daily backups on or off.",
        "4. Flag hosts with no backup in the last 7 days or without daily backups. For those, hosting_daily_backup_order_cost gives the price of daily backups, and hosting_create_backup takes a manual backup now: offer both, and ask before running anything.",
        "5. Never call hosting_restore_backup as part of this check: restoring overwrites the live site.",
        "",
        SAFETY,
      ].join("\n"),
  },
];

/** Prompts whose products are enabled. */
export function availablePrompts(config: Config): PromptDefinition[] {
  return PROMPTS.filter((p) => p.products.every((product) => config.products.includes(product)));
}

/** Every operation / tool name a prompt mentions (checked against the catalog by the tests). */
export function referencedNames(text: string): string[] {
  return [...new Set(text.match(/\b(?:server|cdn|ssl|domain|hosting|paas|parspack)_[a-z0-9_]+\b/g) ?? [])];
}
