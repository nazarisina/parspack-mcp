/**
 * Safety classification of operations: heuristics plus reviewed override lists.
 *
 * Used by `scripts/generate.ts` at build time. Every name in the override lists
 * must match a generated tool name, otherwise the generator fails, so the lists
 * cannot silently go stale when the spec changes.
 */
import type { ArgGate, HttpMethod } from "./types.js";

export interface ClassifyInput {
  name: string;
  method: HttpMethod;
  path: string;
  tag: string;
}

/** Words in a tool name that mark a non-GET operation as destructive. */
const DESTRUCTIVE_WORDS =
  /(^|_)(delete|destroy|remove|uninstall|terminate|purge|restore|rollback|roll_back|reset|rebuild|power_off|shutdown|shut_down|revoke|disconnect|wipe)(_|$)/;

/** Destructive operations the heuristic misses (reviewed by hand). */
export const DESTRUCTIVE_INCLUDE: readonly string[] = [
  // GET endpoints that change state.
  "hosting_restore_backup", // GET .../backups/{backup_id}/restore overwrites the host
  "hosting_terminate_retailer_hosts", // GET .../terminate
  "hosting_suspend_retailer_hosts", // GET .../suspend takes the host offline
  // Credential changes lock out whoever holds the current password.
  "hosting_change_host_password",
  "hosting_change_email_account_password",
  // Reissuing replaces the certificate that is currently issued.
  "ssl_reissue_certificate_with_new_csr",
  // "Creates, resizes or deletes persistent volume claims".
  "paas_sync_persistent_volumes",
  // Retention settings: lowering the limit prunes data that cannot be recovered.
  "paas_set_the_backup_schedule_count", // "how many scheduled backups are kept": older backups are deleted
  "paas_set_image_retention_limit", // "how many old images are kept": images needed for a rollback are deleted
];

/** Operations the heuristic flags as destructive but that are not. */
export const DESTRUCTIVE_EXCLUDE: readonly string[] = [];

/** Tags whose non-GET operations place orders or create invoices. */
const BILLABLE_TAGS = new Set(["Order", "Orders", "Hosting / Orders", "SSL Orders", "Invoices", "Billing"]);
const BILLABLE_PATH = /\/orders(\/|$)/;
/** Quote / validation endpoints under order tags: they never charge. */
const QUOTE_WORDS = /(^|_)(cost|price|pricing|check)(_|$)/;

/** Billable operations the heuristic misses (reviewed by hand). */
export const BILLABLE_INCLUDE: readonly string[] = [
  "server_create_a_new_vm",
  "server_create_new_reserved_ip",
  "domain_renew_domain_invoice", // creates a renewal invoice
  "domain_retry_register_domain", // re-runs a paid registration
  "domain_retry_transfer_domain", // re-runs a paid transfer
  "hosting_add_addon_domain", // "may return an invoice when payment is required"
  "hosting_start_new_file_scan", // priced, see hosting_get_file_scan_price
  "paas_create_an_application",
  "paas_change_resources_v2_supports_disks", // more CPU / RAM / disk costs more
  "paas_change_replica_count",
];

/** Operations the heuristic flags as billable but that are not. */
export const BILLABLE_EXCLUDE: readonly string[] = [
  "paas_claim_a_gift", // adds credit, spends nothing
];

/**
 * GET operations with side effects. They are not treated as read-only: no
 * `readOnlyHint`, and they are hidden when PARSPACK_READ_ONLY=true.
 */
export const MUTATING_GET: readonly string[] = [
  "hosting_restore_backup",
  "hosting_terminate_retailer_hosts",
  "hosting_suspend_retailer_hosts",
  "hosting_activate_retailer_hosts",
  "hosting_active_memcached_extension", // GET .../memcached/activate
  "hosting_find_user_cms", // registers the sites it finds
];

/**
 * Multi-purpose action endpoints where the argument value decides the risk.
 * The tool stays registered, but gated values are removed from the enum and
 * rejected at call time unless the matching env flag is set.
 */
export const ARG_GATES: Readonly<Record<string, ArgGate>> = {
  server_initiate_a_vm_action: {
    arg: "type",
    destructive: ["power_off", "restore", "rebuild", "password_reset", "disable_backups"],
    billable: ["enable_backups", "resize", "snapshot", "change_backup_policy"],
  },
  // "unassign" takes the public IP away from the VM it serves (same class as power_off).
  server_initiate_a_reserved_ip_action: {
    arg: "type",
    destructive: ["unassign"],
    billable: [],
  },
};

/**
 * Notes appended to an argument's description, for rules the API enforces
 * but the spec does not document (found against the live API).
 */
export const PARAM_NOTES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  cdn_order: {
    records:
      'Must contain exactly one apex record: an A or CNAME record with host "@" (otherwise HTTP 422 "There must be one apex A or CNAME record").',
  },
};

/**
 * Default request timeout for slow billable orders, used unless
 * PARSPACK_TIMEOUT_MS (CLI: --timeout) is set. They often take longer than the
 * usual 30 s, and a timeout leaves it unclear whether the order was placed.
 */
export const OPERATION_TIMEOUT_MS: Readonly<Record<string, number>> = {
  cdn_order: 120_000,
  hosting_create_host_order: 120_000,
};

/**
 * Operations that are neither billable nor destructive but need the
 * prepare → confirm step anyway (PARSPACK_CONFIRM_MODE=risky): ordinary
 * updates that can take a site down.
 */
export const CONFIRM_INCLUDE: readonly string[] = [
  "domain_update_name_servers", // wrong name servers take the domain's DNS offline
  "paas_update_environment_variables", // replaces the whole set
];

/**
 * Live-API quirks that matter at the moment of an action. Returned in the
 * preview (`impact.notes`) and again in the confirmation result.
 */
export const OPERATION_NOTES: Readonly<Record<string, readonly string[]>> = {
  cdn_order: [
    "Needs exactly one apex @ A or CNAME record in records.",
    "Can take more than 30 s and still be applied: on a timeout, read the zone list before retrying.",
    "A domain is unique across all Parspack accounts.",
  ],
  hosting_create_host_order: [
    "Returns an invoice; the API cannot pay it. The user pays in the panel; the host becomes active a few minutes after payment.",
    "Orders under 150,000 T must be quarterly or longer (the API answers 403).",
    "bandWidth is required.",
  ],
  server_create_a_new_vm: [
    "The VM reboots once 2 to 3 minutes after creation and joins its VPC only then.",
    "The cloud firewall does not filter VPC traffic.",
  ],
  domain_update_name_servers: ["Wrong name servers take the domain's DNS offline until corrected."],
  paas_update_environment_variables: ["Replaces the whole set: send every variable that should remain."],
};

/**
 * Billable operation -> the side-effect-free, non-billable operation that
 * prices it (see quotes.ts for how the arguments and the answer are mapped).
 */
export const QUOTE_SOURCES: Readonly<Record<string, string>> = {
  server_create_a_new_vm: "server_list_all_vm_sizes",
  server_initiate_a_vm_action: "server_list_all_vm_sizes", // type=resize only
  hosting_create_host_order: "hosting_get_host_order_price",
  hosting_start_new_file_scan: "hosting_get_file_scan_price",
  hosting_daily_backup_order: "hosting_daily_backup_order_cost",
  hosting_modify_host: "hosting_modify_host_cost",
  domain_register_domain: "domain_show_tld_pricing",
  domain_bulk_register_domain: "domain_show_tld_pricing",
  domain_renew_domain: "domain_show_tld_pricing",
  domain_transfer_domain: "domain_show_tld_pricing",
  domain_ir_transfer_domain: "domain_show_tld_pricing",
};

/**
 * Billable operations without an automatic quote, each with the reason and
 * the read operations that show the price. Every billable operation must be
 * in QUOTE_SOURCES or here (a test enforces it), so a new billable endpoint
 * cannot arrive without a decision.
 */
export const UNQUOTED: Readonly<Record<string, { reason: string; suggested: readonly string[] }>> = {
  server_create_new_reserved_ip: { reason: "no price endpoint for reserved IPs", suggested: [] },
  cdn_order: { reason: "the CDN plan prices are not exposed by the API", suggested: [] },
  ssl_create_a_new_ssl_order: { reason: "the product list carries the prices, but not per order", suggested: ["ssl_get_available_ssl_products"] },
  domain_renew_domain_invoice: { reason: "takes a domain id, the TLD price needs the domain name", suggested: ["domain_show_tld_pricing", "domain_list_domains"] },
  domain_retry_transfer_domain: { reason: "re-runs an existing order; the price is on its invoice", suggested: ["domain_show_tld_pricing"] },
  domain_retry_register_domain: { reason: "re-runs an existing order; the price is on its invoice", suggested: ["domain_show_tld_pricing"] },
  hosting_add_addon_domain: { reason: "the price depends on the host's plan", suggested: ["hosting_show_addon_domain_pricing"] },
  hosting_generate_host_invoices: { reason: "issues the invoices that are already due", suggested: ["hosting_retrieve_client_hosts"] },
  hosting_convert_to_retailer_host_order: { reason: "no pricing pair in the API", suggested: ["hosting_show_retailer_pricing"] },
  hosting_wordpress_support_order: { reason: "the price list is not per order", suggested: ["hosting_show_wordpress_support_pricing"] },
  hosting_create_smtp_ip_order: { reason: "the price list is not per order", suggested: ["hosting_show_smtp_ip_pricing"] },
  hosting_create_retailer_order: { reason: "the price list is not per order", suggested: ["hosting_show_retailer_pricing"] },
  hosting_modify_retailer: { reason: "quote body differs from the order body", suggested: ["hosting_modify_retailer_cost"] },
  hosting_create_retailer_host_order: { reason: "the price list is not per order", suggested: ["hosting_show_retailer_pricing"] },
  hosting_modify_retailer_host: { reason: "no pricing pair in the API", suggested: ["hosting_show_retailer_pricing"] },
  hosting_convert_retailer_host_to_host: { reason: "quote body differs from the order body", suggested: ["hosting_get_convert_retailer_host_to_host_order_price"] },
  hosting_transfer_host_between_retailers: { reason: "no pricing pair in the API", suggested: ["hosting_show_retailer_pricing"] },
  paas_change_replica_count: { reason: "cost plans are per cluster, not per change", suggested: ["paas_list_cost_plans_for_the_default_cluster"] },
  paas_create_an_application: { reason: "the template cost needs the plan the user picks", suggested: ["paas_get_template_total_cost", "paas_list_cost_plans_for_the_default_cluster"] },
  paas_change_resources_v2_supports_disks: { reason: "cost plans are per cluster, not per change", suggested: ["paas_list_cost_plans_for_the_default_cluster"] },
  paas_charge_the_wallet: { reason: "the amount charged is the argument itself", suggested: [] },
};

export const ALL_OVERRIDE_NAMES: readonly string[] = [
  ...DESTRUCTIVE_INCLUDE,
  ...DESTRUCTIVE_EXCLUDE,
  ...BILLABLE_INCLUDE,
  ...BILLABLE_EXCLUDE,
  ...MUTATING_GET,
  ...Object.keys(ARG_GATES),
  ...Object.keys(PARAM_NOTES),
  ...Object.keys(OPERATION_TIMEOUT_MS),
  ...CONFIRM_INCLUDE,
  ...Object.keys(OPERATION_NOTES),
  ...Object.keys(QUOTE_SOURCES),
  ...Object.values(QUOTE_SOURCES),
  ...Object.keys(UNQUOTED),
  ...Object.values(UNQUOTED).flatMap((u) => u.suggested),
];

export function isMutatingGet(op: ClassifyInput): boolean {
  return op.method === "GET" && MUTATING_GET.includes(op.name);
}

export function isReadOnly(op: ClassifyInput): boolean {
  return op.method === "GET" && !isMutatingGet(op);
}

export function isDestructive(op: ClassifyInput): boolean {
  if (DESTRUCTIVE_EXCLUDE.includes(op.name)) return false;
  if (DESTRUCTIVE_INCLUDE.includes(op.name)) return true;
  if (op.method === "GET") return false;
  if (op.method === "DELETE") return true;
  return DESTRUCTIVE_WORDS.test(op.name);
}

export function isBillable(op: ClassifyInput): boolean {
  if (BILLABLE_EXCLUDE.includes(op.name)) return false;
  if (BILLABLE_INCLUDE.includes(op.name)) return true;
  if (op.method === "GET") return false;
  if (!BILLABLE_TAGS.has(op.tag) && !BILLABLE_PATH.test(op.path)) return false;
  return !QUOTE_WORDS.test(op.name);
}
