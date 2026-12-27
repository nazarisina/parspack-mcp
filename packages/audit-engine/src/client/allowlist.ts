/**
 * Layers 1 to 3 of the read-only guarantee (section 4.4): the only operations
 * the auditor can name, the GETs it must never call, and the catalog
 * assertions that run before the first request.
 */
import { operationsByName, type OperationDef } from "@parspack/core";
import { AuditAbort } from "../types.js";

/** v0.1: Cloud Server, CDN, SSL and Domains (28 operations). Hosting and PaaS are added with their collectors. */
export const AUDIT_OPERATIONS = [
  // Cloud Server
  "server_list_all_vms",
  "server_list_of_all_firewalls_for_a_user",
  "server_list_all_ssh_keys",
  "server_list_all_snapshots",
  "server_list_reserved_ips",
  "server_list_vm_actions",
  // CDN
  "cdn_get_service_list",
  "cdn_get_service",
  "cdn_index_dns_record",
  "cdn_index_dns_sec_status",
  "cdn_index_ddos_action",
  "cdn_index_hsts",
  "cdn_index_min_tls_version",
  "cdn_index_https_convertor",
  "cdn_index_edge_to_upstream_connection",
  "cdn_index_rate_limit_rule",
  "cdn_index_firewall_rules",
  "cdn_index_ip_reputation",
  "cdn_index_modsec_rules",
  "cdn_get_ns_records",
  "cdn_index_ssl_certificate",
  "cdn_index_cache_settings",
  "cdn_get_monthly_traffic_usage",
  // SSL
  "ssl_list_all_ssl_orders",
  // Domains
  "domain_list_domains",
  "domain_get_domain_details_by_hash",
  "domain_get_name_servers",
  "domain_get_whois_protection",
] as const;

export type AuditOperation = (typeof AUDIT_OPERATIONS)[number];

/** GETs that core classifies as read-only but that an auditor must never call. */
export const NEVER_CALL = [
  "domain_send_domain_epp_code",
  "domain_get_domain_whois_information",
  "ssl_get_ssl_certificate",
  "hosting_generate_backup_download_link",
  "hosting_generate_daily_backup_download_link_for_suspended_host",
  "hosting_download_database",
  "hosting_get_word_press_admin_url",
  "hosting_email_account_messages_list",
  "hosting_check_delete_cms",
  "paas_prepare_a_backup_download",
  "paas_preview_a_restore",
  "paas_start_the_github_redirect",
  "paas_get_the_ai_response",
  "paas_get_source_code_info",
  "paas_get_the_ci_cd_webhook",
  "paas_get_pod_logs",
  "paas_list_api_keys",
  "paas_get_environment_variables",
  "cdn_index_access_log",
  "cdn_index_security_log",
  "cdn_index_error_log",
  "cdn_index_waf_log",
] as const;

const ALLOWED: ReadonlySet<string> = new Set(AUDIT_OPERATIONS);
const NEVER: ReadonlySet<string> = new Set(NEVER_CALL);

export const isAuditOperation = (name: string): name is AuditOperation => ALLOWED.has(name);

/** Why an allowlisted operation fails the catalog assertions, or null. */
export function allowlistViolation(name: string, op: OperationDef | undefined): string | null {
  if (!op) return `${name} is not in the operation catalog`;
  if (op.method !== "GET") return `${name} is ${op.method}, not GET`;
  if (!op.readOnly) return `${name} is not classified read-only`;
  if (op.destructive) return `${name} is classified destructive`;
  if (op.billable) return `${name} is classified billable`;
  if (op.argGate !== undefined) return `${name} has an argument gate`;
  if (NEVER.has(name)) return `${name} is in NEVER_CALL`;
  return null;
}

/**
 * Layer 2: every allowlisted name exists, is a GET, read-only, not destructive,
 * not billable, has no argument gate, and is not in NEVER_CALL.
 * Throws AuditAbort("safety") on the first violation.
 */
export function assertAllowlist(
  byName: ReadonlyMap<string, OperationDef> = operationsByName(),
  names: readonly string[] = AUDIT_OPERATIONS,
): void {
  for (const name of names) {
    const problem = allowlistViolation(name, byName.get(name));
    if (problem) throw new AuditAbort("safety", `Allowlist assertion failed: ${problem}`);
  }
}

let asserted = false;
/** assertAllowlist() once per process, before the first call. */
export function assertAllowlistOnce(): void {
  if (asserted) return;
  assertAllowlist();
  asserted = true;
}
