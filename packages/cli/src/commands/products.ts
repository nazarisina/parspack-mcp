/** parspack ssl | domain | hosting | paas … */
import { resolveHost, resolvePaasApp, type PaasApp } from "@parspack/core";
import type { Command } from "commander";
import { CliError, usageError } from "../errors.js";
import { ask } from "../prompt.js";
import { unwrap, type Runtime } from "../runtime.js";
import { BACKUP_COLUMNS, DOMAIN_COLUMNS, ENV_COLUMNS, HOST_COLUMNS, PAAS_APP_COLUMNS, SSL_ORDER_COLUMNS } from "../views.js";
import { action, choiceOption, collect, group, readStdin, sub, type CliContext } from "./common.js";

const isObj = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

// ===================================================================== SSL

export function registerSsl(cli: CliContext, program: Command): void {
  const ssl = group(cli, program, "ssl", "SSL certificates sold by Parspack (orders and products)");
  sub(cli, ssl, "products", "List SSL certificate products and prices", ["parspack ssl products", "parspack ssl products -o json"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("ssl_get_available_ssl_products");
      rt.print(items);
    }),
  );
  const order = group(cli, ssl, "order", "SSL certificate orders");
  sub(cli, order, "list", "List SSL orders", ["parspack ssl order list", "parspack ssl order list --domain example.com --active"])
    .option("--domain <text>", "only orders whose domain contains this text")
    .option("--active", "only active certificates")
    .option("--expired", "only expired certificates")
    .action(
      action(cli, async (rt, _a, opts) => {
        const { items } = await rt.list("ssl_list_all_ssl_orders", {
          per_page: 100,
          ...(opts.domain ? { domain: opts.domain } : {}),
          ...(opts.active ? { active_services: 1 } : {}),
          ...(opts.expired ? { expired_services: 1 } : {}),
        });
        rt.print(items, { columns: SSL_ORDER_COLUMNS, emptyText: "No SSL orders." });
      }),
    );
  sub(cli, order, "show <order>", "Show an SSL order (by id or domain) with its certificate", ["parspack ssl order show 4821", "parspack ssl order show example.com"]).action(
    action(cli, async (rt, [input]) => {
      const byId = /^\d+$/.test(input);
      const { items } = await rt.list("ssl_list_all_ssl_orders", { per_page: 100, ...(byId ? {} : { domain: input }) });
      const rows = items.filter(isObj);
      const matches = byId ? rows.filter((o) => String(o.id) === input) : rows.filter((o) => String(o.domain ?? "").toLowerCase() === input.toLowerCase());
      if (matches.length === 0) throw usageError(`No SSL order found for "${input}".`, "List them with `parspack ssl order list`.");
      if (matches.length > 1) throw usageError(`"${input}" matches ${matches.length} SSL orders; use the order id.`, `Ids: ${matches.map((o) => o.id).join(", ")}`);
      const found = matches[0]!;
      let certificate: unknown;
      try {
        certificate = unwrap(await rt.read("ssl_get_ssl_certificate", { order_id: found.id }));
      } catch {
        certificate = undefined; // not issued yet
      }
      rt.print({ ...found, ...(certificate !== undefined ? { certificate } : {}) });
    }),
  );
}

// ================================================================== Domain

export function registerDomain(cli: CliContext, program: Command): void {
  const domain = group(cli, program, "domain", "Domain registration: your domains, availability and prices");
  sub(cli, domain, "list", "List your registered domains", ["parspack domain list", "parspack domain list --all -o json"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("domain_list_domains", { perpage: 100 });
      rt.print(items, { columns: DOMAIN_COLUMNS, emptyText: "No domains." });
    }),
  );
  sub(cli, domain, "check <domains...>", "Check whether domains can be registered (and their price)", ["parspack domain check example.ir", "parspack domain check example.com example.net -o json"]).action(
    action(cli, async (rt, [names]) => {
      const rows: Record<string, unknown>[] = [];
      for (const name of names as string[]) {
        const res = await rt.run("domain_domain_availability_check", { domain: name });
        if (!res) return;
        const data = unwrap(res.data);
        rows.push({ domain: name, ...(isObj(data) ? data : { result: data }) });
      }
      rt.print(rows, {
        columns: [
          { header: "DOMAIN", get: "domain" },
          { header: "AVAILABLE", get: "available" },
          { header: "PREMIUM", get: "premium" },
          { header: "PRICE", get: "price" },
        ],
      });
    }),
  );
  sub(cli, domain, "pricing", "Show TLD prices (register, renew, transfer)", ["parspack domain pricing", "parspack domain pricing --tld ir --tld com"])
    .option("--tld <tld>", "only this TLD (repeatable)", collect, [])
    .action(
      action(cli, async (rt, _a, opts) => {
        const res = await rt.run("domain_show_tld_pricing", {});
        if (!res) return;
        const data = unwrap(res.data) as any;
        const table = isObj(data) && isObj(data.tld) ? data.tld : data;
        const wanted = (opts.tld as string[]).map((t) => t.replace(/^\./, "").toLowerCase());
        if (isObj(table)) {
          const rows = Object.entries(table)
            .filter(([tld]) => wanted.length === 0 || wanted.includes(tld.replace(/^\./, "").toLowerCase()))
            .map(([tld, p]) => ({ tld, ...(isObj(p) ? p : { price: p }) }));
          rt.print(rows);
        } else rt.print(table);
      }),
    );
}

// ================================================================= Hosting

async function hostOf(rt: Runtime, input: string): Promise<{ id: string; label: string; domain?: string }> {
  const h = await rt.resolve(resolveHost, input);
  const domain = typeof h.details.domain === "string" ? h.details.domain : input.includes(".") ? input : undefined;
  return { id: h.id, label: h.label, ...(domain ? { domain } : {}) };
}

/** The main domain of a host: from the lookup, or one detail call when an id was given. */
async function hostDomain(rt: Runtime, host: { id: string; domain?: string }, explicit?: string): Promise<string> {
  if (explicit) return explicit;
  if (host.domain) return host.domain;
  // A read-only detail call: sent for real even in dry-run mode.
  let body: unknown;
  try {
    body = await rt.read("hosting_host_detail", { host_id: host.id });
  } catch (error) {
    if (rt.dryRun && error instanceof CliError) {
      throw new CliError(`Dry run: could not look up host ${host.id}, so nothing can be previewed. ${error.message}`, error.exitCode, "Pass --domain (the host's main domain) to skip the lookup.");
    }
    throw error;
  }
  const detail = unwrap(body) as any;
  const d = detail?.domain ?? detail?.host?.domain;
  if (!d) throw usageError(`${rt.dryRun ? "Dry run: " : ""}Could not tell the host's main domain; pass --domain.`);
  return String(d);
}

export function registerHosting(cli: CliContext, program: Command): void {
  const hosting = group(cli, program, "hosting", "Shared hosting: hosts, email, databases, cron, SSL, backups (hosts by domain or id)");
  sub(cli, hosting, "list", "List hosting services", ["parspack hosting list"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("hosting_retrieve_client_hosts");
      rt.print(items, { columns: HOST_COLUMNS, emptyText: "No hosting services." });
    }),
  );
  sub(cli, hosting, "show <host>", "Show a hosting service", ["parspack hosting show example.com"]).action(
    action(cli, async (rt, [input]) => {
      const h = await hostOf(rt, input);
      const res = await rt.run("hosting_host_detail", { host_id: h.id });
      if (res) rt.print(unwrap(res.data));
    }),
  );

  // email
  const email = group(cli, hosting, "email", "Email accounts");
  sub(cli, email, "list <host>", "List email accounts of the host's domain", ["parspack hosting email list example.com"])
    .option("--domain <domain>", "addon domain to list (default: the main domain)")
    .action(
      action(cli, async (rt, [input], opts) => {
        const h = await hostOf(rt, input);
        const { items } = await rt.list("hosting_list_email_accounts", { host_id: h.id, domain: await hostDomain(rt, h, opts.domain) });
        rt.print(items, { emptyText: "No email accounts." });
      }),
    );
  sub(cli, email, "create <host> <user>", "Create an email account (password from --password-stdin or prompt)", [
    "parspack hosting email create example.com info",
    "printf '%s' \"$MAIL_PASSWORD\" | parspack hosting email create example.com info --password-stdin --quota 500",
  ])
    .option("--domain <domain>", "addon domain (default: the main domain)")
    .option("--password-stdin", "read the password from stdin")
    .option("--quota <mb>", "mailbox quota in MB")
    .action(
      action(cli, async (rt, [input, user], opts) => {
        const h = await hostOf(rt, input);
        const password = await secretInput(rt, opts.passwordStdin, `Password for ${user}: `);
        const res = await rt.run("hosting_create_email_account", {
          host_id: h.id,
          username: user,
          password,
          ...(opts.domain || h.domain ? { domain: opts.domain ?? h.domain } : {}),
          ...(opts.quota !== undefined ? { quota: Number(opts.quota) } : {}),
        });
        if (res) rt.printWrite(`Email account ${user}@${opts.domain ?? h.domain ?? h.label} created`, res);
      }),
    );
  sub(cli, email, "delete <host> <user>", "Delete an email account and its mail (destructive)", ["parspack hosting email delete example.com old"])
    .option("--domain <domain>", "addon domain (default: the main domain)")
    .action(
      action(cli, async (rt, [input, user], opts) => {
        const h = await hostOf(rt, input);
        const domain = await hostDomain(rt, h, opts.domain);
        const res = await rt.run("hosting_delete_email_account", { host_id: h.id, domain, username: user }, { target: `${user}@${domain}`, targetKind: "mailbox" });
        if (res) rt.printWrite(`Email account ${user}@${domain} deleted`, res);
      }),
    );

  // databases
  const db = group(cli, hosting, "db", "MySQL databases");
  sub(cli, db, "list <host>", "List databases", ["parspack hosting db list example.com"]).action(
    action(cli, async (rt, [input]) => {
      const h = await hostOf(rt, input);
      const { items } = await rt.list("hosting_get_databases", { host_id: h.id, with_prefix: 1 });
      rt.print(items, { emptyText: "No databases." });
    }),
  );
  sub(cli, db, "create <host> <name>", "Create a database (optionally with a user)", [
    "parspack hosting db create example.com shop",
    "parspack hosting db create example.com shop --user shop --password-stdin < pw.txt",
  ])
    .option("--user <name>", "also create this database user")
    .option("--password-stdin", "read the user's password from stdin")
    .action(
      action(cli, async (rt, [input, name], opts) => {
        const h = await hostOf(rt, input);
        const password = opts.user ? await secretInput(rt, opts.passwordStdin, `Password for database user ${opts.user}: `) : undefined;
        const res = await rt.run("hosting_create_database", {
          host_id: h.id,
          database_name: name,
          ...(opts.user ? { database_username: opts.user, database_user_password: password } : {}),
        });
        if (res) rt.printWrite(`Database ${name} created on ${h.label}`, res);
      }),
    );
  sub(cli, db, "delete <host> <name>", "Delete a database (destructive: type its name)", ["parspack hosting db delete example.com host_shop"]).action(
    action(cli, async (rt, [input, name]) => {
      const h = await hostOf(rt, input);
      const res = await rt.run("hosting_delete_database", { host_id: h.id, database: name }, { target: name, targetKind: "database" });
      if (res) rt.printWrite(`Database ${name} deleted`, res);
    }),
  );

  // cron
  const cron = group(cli, hosting, "cron", "Cron jobs");
  sub(cli, cron, "list <host>", "List cron jobs", ["parspack hosting cron list example.com"]).action(
    action(cli, async (rt, [input]) => {
      const h = await hostOf(rt, input);
      const { items } = await rt.list("hosting_list_cron_jobs", { host_id: h.id });
      rt.print(items, { emptyText: "No cron jobs." });
    }),
  );
  sub(cli, cron, "add <host> <schedule> <command>", 'Add a cron job; schedule is five fields, e.g. "*/5 * * * *"', [
    "parspack hosting cron add example.com '*/15 * * * *' /home/user/public_html/cron.php",
  ]).action(
    action(cli, async (rt, [input, schedule, command]) => {
      const fields = String(schedule).trim().split(/\s+/);
      if (fields.length !== 5) throw usageError(`schedule must have 5 fields (minute hour day-of-month month day-of-week), got "${schedule}".`);
      const [minute, hour, dayofmonth, month, dayofweek] = fields;
      const h = await hostOf(rt, input);
      const res = await rt.run("hosting_create_cron_job", { host_id: h.id, minute, hour, dayofmonth, month, dayofweek, command });
      if (res) rt.printWrite(`Cron job added on ${h.label}`, res);
    }),
  );
  sub(cli, cron, "delete <host> <cron-id>", "Delete a cron job (destructive)", ["parspack hosting cron delete example.com 3"]).action(
    action(cli, async (rt, [input, id]) => {
      const h = await hostOf(rt, input);
      const res = await rt.run("hosting_delete_cron_job", { host_id: h.id, cronId: String(id) }, { target: String(id), targetKind: "cron job" });
      if (res) rt.printWrite(`Cron job ${id} deleted`, res);
    }),
  );

  // ssl
  const hssl = group(cli, hosting, "ssl", "SSL certificates of hosted domains");
  sub(cli, hssl, "status <host>", "Show the SSL status of every domain on the host", ["parspack hosting ssl status example.com"]).action(
    action(cli, async (rt, [input]) => {
      const h = await hostOf(rt, input);
      const { items } = await rt.list("hosting_list_of_domains_ssl_status", { host_id: h.id });
      rt.print(items);
    }),
  );
  sub(cli, hssl, "install-free <host>", "Install a free (Let's Encrypt) certificate", ["parspack hosting ssl install-free example.com --subdomain www --subdomain mail"])
    .option("--domain <domain>", "domain to cover (default: the main domain)")
    .option("--subdomain <name>", "also cover this subdomain (repeatable)", collect, [])
    .action(
      action(cli, async (rt, [input], opts) => {
        const h = await hostOf(rt, input);
        const domain = await hostDomain(rt, h, opts.domain);
        const res = await rt.run("hosting_install_ssl_free_certificate", { host_id: h.id, main_domain: domain, subdomains: opts.subdomain });
        if (res) rt.printWrite(`Free certificate requested for ${domain}`, res);
      }),
    );

  // backups
  const backup = group(cli, hosting, "backup", "Host backups");
  sub(cli, backup, "list <host>", "List backups", ["parspack hosting backup list example.com"]).action(
    action(cli, async (rt, [input]) => {
      const h = await hostOf(rt, input);
      const { items } = await rt.list("hosting_list_backups", { host_id: h.id });
      rt.print(items, { columns: BACKUP_COLUMNS, emptyText: "No backups." });
    }),
  );
  sub(cli, backup, "create <host>", "Start a backup", ["parspack hosting backup create example.com", "parspack hosting backup create example.com --type database --name before-upgrade"])
    .addOption(choiceOption("--type <type>", "Full (files and databases), local_full (files) or database", ["Full", "local_full", "database"]).default("Full"))
    .option("--name <label>", "backup label")
    .action(
      action(cli, async (rt, [input], opts) => {
        const h = await hostOf(rt, input);
        const res = await rt.run("hosting_create_backup", { host_id: h.id, backup_type: opts.type, ...(opts.name ? { backup_name: opts.name } : {}) });
        if (res) rt.printWrite(`Backup of ${h.label} started`, res);
      }),
    );
  sub(cli, backup, "restore <host> <backup-id>", "Restore a backup over the current files (destructive: type the host domain)", ["parspack hosting backup restore example.com 345"]).action(
    action(cli, async (rt, [input, id]) => {
      const h = await hostOf(rt, input);
      const res = await rt.run("hosting_restore_backup", { host_id: h.id, backup_id: Number(id) }, { target: h.label, targetKind: "host" });
      if (res) rt.printWrite(`Restore of backup ${id} on ${h.label} started`, res);
    }),
  );
}

/** A secret from stdin (--password-stdin) or a hidden prompt; never from argv. */
async function secretInput(rt: Runtime, fromStdin: boolean | undefined, label: string): Promise<string> {
  if (fromStdin) {
    const value = (await readStdin(rt.io)).replace(/\r?\n$/, "");
    if (!value) throw usageError("No password on stdin.");
    return value;
  }
  if (rt.dryRun) return "<password>";
  if (!rt.interactive) throw usageError("A password is needed: pipe it with --password-stdin.");
  const value = await ask(rt.io.stdin, rt.io.stderr, label, true);
  if (!value) throw usageError("Empty password.");
  return value;
}

// ==================================================================== PaaS

function appArgs(app: PaasApp): Record<string, unknown> {
  return {
    applicationServiceKind: app.kind,
    deploymentConfig: app.name,
    ...(app.namespace ? { namespace: app.namespace } : {}),
    ...(app.clusterId !== undefined ? { cluster_id: app.clusterId } : {}),
  };
}

async function appOf(rt: Runtime, input: string): Promise<PaasApp> {
  return (await rt.resolve(resolvePaasApp, input)).details;
}

/** Flatten {containers: [{name, env: [...]}]} into rows. */
function envRows(data: unknown): Record<string, unknown>[] {
  const containers = isObj(data) && Array.isArray(data.containers) ? data.containers : Array.isArray(data) ? data : [];
  const rows: Record<string, unknown>[] = [];
  for (const c of containers.filter(isObj)) {
    for (const e of (Array.isArray(c.env) ? c.env : []).filter(isObj)) {
      rows.push({ container: c.name, name: e.name, value: e.value ?? (e.valueFrom ? JSON.stringify(e.valueFrom) : "") });
    }
  }
  return rows;
}

export function registerPaas(cli: CliContext, program: Command): void {
  const paas = group(cli, program, "paas", "PaaS: applications, environment, domains, backups (apps by name)");
  const app = group(cli, paas, "app", "Applications (deployments)");
  sub(cli, app, "list", "List applications", ["parspack paas app list"]).action(
    action(cli, async (rt) => {
      const { items } = await rt.list("paas_list_applications");
      rt.print(items, { columns: PAAS_APP_COLUMNS, emptyText: "No applications." });
    }),
  );
  sub(cli, app, "show <app>", "Show an application", ["parspack paas app show my-n8n"]).action(
    action(cli, async (rt, [input]) => {
      const found = await rt.resolve(resolvePaasApp, input);
      rt.print({ ...found.details });
    }),
  );
  for (const [cmdName, op, verb, extra] of [
    ["restart", "paas_restart_an_application", "restarted", ""],
    ["power-on", "paas_power_on_an_application", "powered on", ""],
    ["power-off", "paas_power_off_an_application", "powered off", " (destructive: the app goes offline)"],
  ] as const) {
    sub(cli, app, `${cmdName} <app>`, `${cmdName === "restart" ? "Restart" : cmdName === "power-on" ? "Power on" : "Power off"} an application${extra}`, [`parspack paas app ${cmdName} my-n8n`]).action(
      action(cli, async (rt, [input]) => {
        const a = await appOf(rt, input);
        const res = await rt.run(op, appArgs(a), { target: a.name, targetKind: "application" });
        if (res) rt.printWrite(`Application ${a.name} ${verb}`, res);
      }),
    );
  }

  // env
  const env = group(cli, paas, "env", "Environment variables");
  sub(cli, env, "get <app> [name]", "Show environment variables (or one value)", ["parspack paas env get my-n8n", "parspack paas env get my-n8n LOG_LEVEL -o raw"]).action(
    action(cli, async (rt, [input, name]) => {
      const a = await appOf(rt, input);
      const res = await rt.run("paas_get_environment_variables", appArgs(a));
      if (!res) return;
      const rows = envRows(unwrap(res.data));
      if (name) {
        const hit = rows.filter((r) => r.name === name);
        if (hit.length === 0) throw usageError(`${name} is not set on ${a.name}.`);
        rt.print(rt.format === "table" || rt.format === "raw" ? hit[0]!.value : hit);
        return;
      }
      rt.print(rows, { columns: ENV_COLUMNS, emptyText: "No environment variables." });
    }),
  );
  const changeEnv = async (rt: Runtime, input: string, opts: Record<string, any>, edit: (vars: Record<string, any>[]) => void, message: string): Promise<void> => {
    const a = await appOf(rt, input);
    // The update sends the full list, so the current variables are read first
    // (a GET, sent for real even in dry-run mode).
    let current: unknown;
    try {
      current = await rt.read("paas_get_environment_variables", appArgs(a));
    } catch (error) {
      if (rt.dryRun && error instanceof CliError) {
        throw new CliError(`Dry run: could not read the current variables of ${a.name}, so nothing can be previewed. ${error.message}`, error.exitCode, error.hint, error.details);
      }
      throw error;
    }
    const data = unwrap(current);
    const containers = (isObj(data) && Array.isArray(data.containers) ? data.containers : Array.isArray(data) ? data : []).filter(isObj);
    if (containers.length === 0) throw usageError(`No containers found on ${a.name}.`);
    const targets = opts.container ? containers.filter((c) => c.name === opts.container) : [containers[0]!];
    if (targets.length === 0) throw usageError(`No container named ${opts.container}; containers: ${containers.map((c) => c.name).join(", ")}.`);
    for (const c of targets) {
      c.env = Array.isArray(c.env) ? c.env : [];
      edit(c.env);
    }
    const body = containers.map((c) => ({ name: c.name, env: (c.env ?? []).map((e: any) => Object.fromEntries(Object.entries(e).filter(([k]) => ["name", "value", "readonly", "valueFrom"].includes(k)))) }));
    const res = await rt.run("paas_update_environment_variables", { ...appArgs(a), containers: body }, { target: a.name, targetKind: "application" });
    if (res) rt.printWrite(`${message} on ${a.name}`, res);
  };
  sub(cli, env, "set <app> <pairs...>", "Set variables (NAME=value …); the app restarts", ["parspack paas env set my-n8n LOG_LEVEL=debug TZ=Asia/Tehran"])
    .option("--container <name>", "container to change (default: the first)")
    .action(
      action(cli, async (rt, [input, pairs], opts) => {
        const values = (pairs as string[]).map((p) => {
          const i = p.indexOf("=");
          if (i <= 0) throw usageError(`Expected NAME=value, got "${p}".`);
          return [p.slice(0, i), p.slice(i + 1)] as const;
        });
        await changeEnv(
          rt,
          input,
          opts,
          (vars) => {
            for (const [name, value] of values) {
              const existing = vars.find((v) => v.name === name);
              if (existing) {
                existing.value = value;
                delete existing.valueFrom;
              } else vars.push({ name, value });
            }
          },
          `Set ${values.map(([n]) => n).join(", ")}`,
        );
      }),
    );
  sub(cli, env, "unset <app> <names...>", "Remove variables; the app restarts", ["parspack paas env unset my-n8n DEBUG"])
    .option("--container <name>", "container to change (default: the first)")
    .action(
      action(cli, async (rt, [input, names], opts) => {
        await changeEnv(
          rt,
          input,
          opts,
          (vars) => {
            for (const n of names as string[]) {
              const i = vars.findIndex((v) => v.name === n);
              if (i >= 0) vars.splice(i, 1);
            }
          },
          `Removed ${(names as string[]).join(", ")}`,
        );
      }),
    );

  // domain
  const pdomain = group(cli, paas, "domain", "Custom domains of an application");
  sub(cli, pdomain, "add <app> <domain>", "Route a domain to the application (HTTPS by default)", ["parspack paas domain add my-n8n n8n.example.com --service my-n8n --port 5678"])
    .requiredOption("--service <name>", "service to route to (see `parspack call paas_list_services`)")
    .option("--port <port>", "service port")
    .option("--no-ssl", "plain HTTP only")
    .action(
      action(cli, async (rt, [input, domain], opts) => {
        const a = await appOf(rt, input);
        const res = await rt.run("paas_add_a_domain_route", {
          ...appArgs(a),
          domain: String(domain).toLowerCase(),
          service: opts.service,
          has_ssl: opts.ssl !== false,
          private_ssl: false,
          ...(opts.port ? { port: Number(opts.port) } : {}),
        });
        if (res) rt.printWrite(`${domain} routed to ${a.name}`, res);
      }),
    );

  // backup
  const pbackup = group(cli, paas, "backup", "Application backups");
  sub(cli, pbackup, "list <app>", "List backups", ["parspack paas backup list my-n8n"]).action(
    action(cli, async (rt, [input]) => {
      const a = await appOf(rt, input);
      const { items } = await rt.list("paas_list_backups", appArgs(a));
      rt.print(items, { columns: BACKUP_COLUMNS, emptyText: "No backups." });
    }),
  );
  sub(cli, pbackup, "create <app>", "Take a backup now", ["parspack paas backup create my-n8n"]).action(
    action(cli, async (rt, [input]) => {
      const a = await appOf(rt, input);
      const res = await rt.run("paas_create_a_backup", appArgs(a));
      if (res) rt.printWrite(`Backup of ${a.name} started`, res);
    }),
  );
}
