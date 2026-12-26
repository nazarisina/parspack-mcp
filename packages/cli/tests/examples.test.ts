/**
 * Every example shown in `--help` is executed against a fake Parspack API:
 * - live (with --yes and both allowances): exits 0, prints parseable output,
 *   and sends the operation the command is documented to call;
 * - with --dry-run: exits 0 and sends NO write (only side-effect-free GETs
 *   used for name lookups reach the API).
 */
import { describe, expect, it } from "vitest";
import type { CliContext } from "../src/commands/common.js";
import { buildProgram } from "../src/program.js";
import { fakeApi } from "./fake-api.js";
import { cli } from "./harness.js";

/** Minimal shell-words split (single and double quotes). */
function words(line: string): string[] {
  const out: string[] = [];
  const re = /'([^']*)'|"([^"]*)"|(\S+)/g;
  for (let m = re.exec(line); m; m = re.exec(line)) out.push(m[1] ?? m[2] ?? m[3]!);
  return out;
}

interface Example {
  command: string;
  line: string;
  argv: string[];
  stdin?: string;
}

function collectExamples(): Example[] {
  const ctx: CliContext = { io: { stdout: { write: () => true }, stderr: { write: () => true }, env: {} } as never, examples: new Map() };
  buildProgram(ctx);
  const out: Example[] = [];
  for (const [cmd, examples] of ctx.examples) {
    if (cmd.commands.length > 0) continue;
    const path: string[] = [];
    for (let c: typeof cmd | null = cmd; c?.parent; c = c.parent) path.unshift(c.name());
    for (const line of examples) {
      let text = line;
      let stdin: string | undefined;
      // Piped input: feed it as stdin.
      const pipe = /^(?:printf '%s' "\$\w+"|echo "\$\w+") \| (.*)$/.exec(text);
      if (pipe) {
        text = pipe[1]!;
        stdin = "piped-Secret-Value-123";
      }
      const redirect = / < \S+$/.exec(text);
      if (redirect) {
        text = text.slice(0, redirect.index);
        stdin = "file-Secret-Value-123";
      }
      // Shell-only examples (process substitution, redirects to files, @files, cat |).
      if (!text.startsWith("parspack ") || /[<>|]| @|\$\{/.test(text)) continue;
      out.push({ command: path.join(" "), line, argv: words(text).slice(1), ...(stdin !== undefined ? { stdin } : {}) });
    }
  }
  return out;
}

const OFFLINE = new Set(["search", "describe", "completion", "profiles list", "profiles use", "profiles remove", "logout", "login"]);
/** Account commands need saved profiles or a terminal: covered in ux.test.ts. Commands that prompt for a password without --password-stdin need a terminal too. */
const SKIP = (ex: Example): boolean => ["login", "logout", "profiles use", "profiles remove"].includes(ex.command) || (ex.command === "hosting email create" && !ex.argv.includes("--password-stdin"));
const EXAMPLES = collectExamples().filter((e) => !SKIP(e));

/** The operation each command must send (the main one, after any lookups). */
const SENDS: Record<string, string | string[]> = {
  "server vm list": "server_list_all_vms",
  "server vm show": "server_retrieve_an_existing_vm",
  "server vm create": "server_create_a_new_vm",
  "server vm delete": "server_destroy_an_existing_vm",
  "server vm power-on": "server_initiate_a_vm_action",
  "server vm power-off": "server_initiate_a_vm_action",
  "server vm reboot": "server_initiate_a_vm_action",
  "server vm rebuild": "server_initiate_a_vm_action",
  "server vm resize": "server_initiate_a_vm_action",
  "server vm snapshot": "server_initiate_a_vm_action",
  "server image list": "server_list_all_images",
  "server size list": "server_list_all_vm_sizes",
  "server region list": "server_list_all_data_center_regions",
  "server firewall list": "server_list_of_all_firewalls_for_a_user",
  "server firewall show": "server_retrieve_an_existing_firewall",
  "server firewall create": "server_create_a_new_firewall",
  "server firewall delete": "server_delete_a_firewall",
  "server ssh-key list": "server_list_all_ssh_keys",
  "server ssh-key add": "server_create_ssh_key",
  "server ssh-key remove": "server_delete_ssh_key",
  "server action wait": ["server_retrieve_a_vm_action", "server_retrieve_an_action"],
  "cdn zone list": "cdn_get_service_list",
  "cdn zone show": "cdn_get_service",
  "cdn zone create": "cdn_order",
  "cdn zone delete": "cdn_destroy_service",
  "cdn dns list": "cdn_index_dns_record",
  "cdn dns add": "cdn_store_dns_record",
  "cdn dns delete": "cdn_delete_dns_record",
  "cdn ddos show": "cdn_index_ddos_action",
  "cdn ddos set": "cdn_update_ddos_action",
  "cdn ssl show": "cdn_index_ssl_certificate",
  "cdn ssl set-min-tls": "cdn_update_min_tls_version",
  "cdn ssl hsts": "cdn_update_hsts",
  "cdn cache settings": "cdn_index_cache_settings",
  "cdn cache purge": "cdn_destroy_cache",
  "cdn cache set-rule": "cdn_update_cache_rule",
  "cdn cache set-ttl": "cdn_update_cache_ttl",
  "cdn rule origin list": "cdn_index_origin_rules",
  "cdn rule origin delete": "cdn_delete_origin_rule",
  "cdn rule origin add": "cdn_store_origin_rule",
  "cdn rule page list": "cdn_index_page_rules",
  "cdn rule page delete": "cdn_destroy_page_rule",
  "cdn rule page add": "cdn_store_page_rule",
  "cdn rule transform list": "cdn_index_transform_rules",
  "cdn rule transform delete": "cdn_delete_transform_rule",
  "cdn rule transform add": "cdn_store_transform_rule",
  "cdn rule rate-limit list": "cdn_index_rate_limit_rule",
  "cdn rule rate-limit delete": "cdn_delete_rate_limit_rule",
  "cdn rule rate-limit add": "cdn_store_rate_limit_rule",
  "cdn lb list": "cdn_index_load_balance",
  "cdn lb add": "cdn_store_load_balance",
  "ssl products": "ssl_get_available_ssl_products",
  "ssl order list": "ssl_list_all_ssl_orders",
  "domain list": "domain_list_domains",
  "domain check": "domain_domain_availability_check",
  "domain pricing": "domain_show_tld_pricing",
  "hosting list": "hosting_retrieve_client_hosts",
  "hosting show": "hosting_host_detail",
  "hosting email list": "hosting_list_email_accounts",
  "hosting email create": "hosting_create_email_account",
  "hosting email delete": "hosting_delete_email_account",
  "hosting db list": "hosting_get_databases",
  "hosting db create": "hosting_create_database",
  "hosting db delete": "hosting_delete_database",
  "hosting cron list": "hosting_list_cron_jobs",
  "hosting cron add": "hosting_create_cron_job",
  "hosting cron delete": "hosting_delete_cron_job",
  "hosting ssl status": "hosting_list_of_domains_ssl_status",
  "hosting ssl install-free": "hosting_install_ssl_free_certificate",
  "hosting backup list": "hosting_list_backups",
  "hosting backup create": "hosting_create_backup",
  "hosting backup restore": "hosting_restore_backup",
  "paas app list": "paas_list_applications",
  "paas app restart": "paas_restart_an_application",
  "paas app power-on": "paas_power_on_an_application",
  "paas app power-off": "paas_power_off_an_application",
  "paas env get": "paas_get_environment_variables",
  "paas env set": "paas_update_environment_variables",
  "paas env unset": "paas_update_environment_variables",
  "paas domain add": "paas_add_a_domain_route",
  "paas backup list": "paas_list_backups",
  "paas backup create": "paas_create_a_backup",
  overview: ["server_list_all_vms", "cdn_get_service_list"],
};

const withOutput = (argv: string[]): string[] => (argv.some((a) => a === "-o" || a.startsWith("--output")) ? argv : [...argv, "-o", "json"]);
const RISK = ["--yes", "--allow-destructive", "--allow-billing"];

describe("help examples", () => {
  it("covers every leaf command except the interactive / shell-only ones", () => {
    const covered = new Set(EXAMPLES.map((e) => e.command));
    expect(covered.size).toBeGreaterThan(90);
    for (const command of Object.keys(SENDS)) expect(covered.has(command), command).toBe(true);
  });

  it.each(EXAMPLES.map((e) => [e.line, e] as const))("live: %s", async (_line, ex) => {
    const api = fakeApi();
    const argv = ex.argv.includes("--dry-run") ? ex.argv : withOutput([...ex.argv, ...RISK]);
    const res = await cli(argv, { fetch: api.fetch, ...(ex.stdin !== undefined ? { stdin: ex.stdin } : {}) });
    expect(res.stderr, res.stderr).not.toMatch(/TypeError|Cannot read|undefined is not|\n\s+at /);
    expect(res.code, `${argv.join(" ")}\n${res.stderr}`).toBe(0);
    if (argv.includes("json") && res.stdout.trim()) expect(() => JSON.parse(res.stdout), res.stdout).not.toThrow();
    if (!OFFLINE.has(ex.command) && !argv.includes("--offline") && !ex.argv.includes("--dry-run")) expect(api.calls.length, "no request sent").toBeGreaterThan(0);
    const want = [SENDS[ex.command] ?? []].flat();
    if (want.length > 0 && !ex.argv.includes("--dry-run")) {
      const sent = api.calls.map((c) => c.op?.name);
      expect(want.some((w) => sent.includes(w)), `${ex.command} must call ${want.join(" or ")}; sent ${sent.join(", ")}`).toBe(true);
    }
    for (const c of api.calls) expect(c.op, `${c.method} ${c.url.pathname} is not a catalog operation`).toBeDefined();
  });

  it.each(EXAMPLES.filter((e) => !OFFLINE.has(e.command)).map((e) => [e.line, e] as const))("dry-run sends no write: %s", async (_line, ex) => {
    const api = fakeApi();
    const res = await cli(withOutput([...ex.argv, "--dry-run"]), { fetch: api.fetch, ...(ex.stdin !== undefined ? { stdin: ex.stdin } : {}) });
    expect(res.code, res.stderr).toBe(0);
    for (const c of api.calls) {
      expect(c.method, `${c.op?.name} sent in dry-run`).toBe("GET");
      expect(c.op?.readOnly, `${c.op?.name} has side effects`).toBe(true);
    }
    const want = [SENDS[ex.command] ?? []].flat();
    const plainJson = !ex.argv.includes("-o") && !ex.argv.includes("--query");
    if (plainJson && want.length > 0 && api.calls.every((c) => !want.includes(c.op?.name ?? ""))) {
      // Not sent: it must be in the preview instead.
      expect(res.stdout).toContain('"dry_run": true');
    }
  });
});
