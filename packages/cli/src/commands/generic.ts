/** overview, search, describe, call: the whole API without curated commands. */
import {
  accountOverview,
  blockedArgValues,
  extractList,
  gateReason,
  loadOperations,
  operationDetails,
  OperationIndex,
  PRODUCT_NAMES,
  PRODUCTS,
  waitForAction,
  type JsonSchema,
  type OperationDef,
} from "@parspack/core";
import type { Command } from "commander";
import { usageError } from "../errors.js";
import { QUOTES } from "../quotes.js";
import { Stop, type Runtime } from "../runtime.js";
import { action, collect, int, parseParams, readJsonData, sub, type CliContext } from "./common.js";

const isObj = (v: unknown): v is Record<string, any> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function flags(op: OperationDef): string {
  return [op.readOnly ? "read-only" : "", op.destructive ? "DESTRUCTIVE" : "", op.billable ? "BILLABLE" : "", op.argGate ? `risky ${op.argGate.arg} values` : "", op.deprecated ? "deprecated" : ""]
    .filter(Boolean)
    .join(", ");
}

function typeOf(schema: JsonSchema | undefined): string {
  if (!schema) return "";
  const t = Array.isArray(schema.type) ? schema.type.join("|") : (schema.type ?? "");
  if (t === "array" && schema.items) return `${typeOf(schema.items)}[]`;
  return t;
}

export const OVERVIEW_DISABLED = "product disabled (--products / PARSPACK_PRODUCTS)";

/** A short table cell for a failed overview probe; the full message is in -o json / yaml and --debug. */
export function overviewErrorCell(r: { http_status?: number; error?: string }): string {
  const status = r.http_status;
  const error = String(r.error ?? "");
  if (/is larger than \d+ bytes/.test(error)) return "response too large";
  if (status !== undefined && status >= 300 && status < 400) return `redirect (${status})`;
  switch (status) {
    case 401:
      return "unauthorized (401)";
    case 403:
      return /CDN plan|hasn'?t access to this action/i.test(error) ? "plan limit (403)" : "no access (403)";
    case 404:
      return "not found (404)";
    case 429:
      return "rate limited (429)";
    case undefined:
    case 0:
      if (/did not answer in time|timed? ?out/i.test(error)) return "timeout";
      return /network|ECONN|ENOTFOUND|EAI_AGAIN|DNS|fetch failed|socket/i.test(error) ? "unreachable" : "error";
    default:
      return `error ${status}`;
  }
}

/** Wait for a VM action started by a call (--wait). */
export async function waitForVmAction(rt: Runtime, vmId: string | undefined, body: unknown, timeoutSeconds = 600): Promise<Record<string, any> | undefined> {
  const actionId = isObj(body) && isObj(body.action) ? body.action.id : undefined;
  if (actionId === undefined) {
    rt.warn("The response has no action id; nothing to wait for.");
    return undefined;
  }
  rt.info(rt.colors.dim(`Waiting for action ${actionId}…`));
  const result = rt.outcome(
    await waitForAction(rt.ctx, {
      actionId: String(actionId),
      ...(vmId ? { vmId } : {}),
      timeoutSeconds,
      pollIntervalSeconds: 5,
      onPoll: (status, waited) => rt.info(rt.colors.dim(`  ${status || "pending"} (${waited}s)`)),
    }),
  );
  return result;
}

export function registerGeneric(cli: CliContext, program: Command): void {
  sub(cli, program, "overview", "Summary of the whole account: VMs, CDN zones, SSL orders, domains, hosting services and PaaS apps", [
    "parspack overview",
    "parspack overview --products server,cdn",
    "parspack overview -o json --query 'products.server.items[*].name'",
  ])
    .option("--max-items <n>", "items listed per product (0 = counts only)", "20")
    .action(
      action(cli, async (rt, _args, opts) => {
        const maxItems = int(opts.maxItems, "--max-items", { min: 0, max: 500 });
        const result = rt.outcome(await accountOverview(rt.ctx, { maxItems, disabledReason: OVERVIEW_DISABLED }));
        if (rt.format !== "table" || rt.opts.query) {
          rt.print(result);
          return;
        }
        const failed = PRODUCTS.filter((p) => result.products[p]?.status === "error");
        // Full messages stay in -o json / yaml; --debug also prints them here, on stderr.
        if (rt.opts.debug) for (const p of failed) rt.info(`${PRODUCT_NAMES[p]}: ${result.products[p].error ?? "error"}${result.products[p].note ? `\n${result.products[p].note}` : ""}`);
        const rows = PRODUCTS.filter((p) => result.products[p]).map((p) => {
          const r = result.products[p];
          const names = Array.isArray(r.items) ? r.items.map((i: any) => i.name ?? i.domain ?? i.id).filter(Boolean) : [];
          return {
            product: PRODUCT_NAMES[p],
            status: r.status === "ok" ? rt.colors.green("ok") : r.status === "error" ? rt.colors.red(overviewErrorCell(r)) : r.status,
            count: r.count ?? "",
            details: r.status === "error" ? "" : r.reason ?? names.join(", "),
          };
        });
        if (failed.length > 0 && !rt.opts.debug) rt.info(rt.colors.dim("Some products failed: see the details with -o json (or --debug)."));
        rt.print(rows, {
          columns: [
            { header: "PRODUCT", get: "product" },
            { header: "STATUS", get: "status" },
            { header: "COUNT", get: "count" },
            { header: "ITEMS", get: "details" },
          ],
        });
      }),
    );

  sub(cli, program, "search <keywords...>", "Ranked search over all 490 API operations (names, summaries, tags, paths, parameters)", [
    "parspack search dns record",
    "parspack search snapshot --product server",
    "parspack search backup --method GET --limit 5",
  ])
    .option("--product <product>", `limit to one product (${PRODUCTS.join(", ")})`)
    .option("--method <method>", "limit to one HTTP method")
    .option("--tag <tag>", "limit to one tag (API section)")
    .option("--limit <n>", "max results", "20")
    .action(
      action(cli, async (rt, [keywords], opts) => {
        const product = opts.product ? String(opts.product).toLowerCase() : undefined;
        if (product && !(PRODUCTS as readonly string[]).includes(product)) throw usageError(`Unknown product "${opts.product}". Use one of: ${PRODUCTS.join(", ")}.`);
        const limit = int(opts.limit, "--limit", { min: 1, max: 500 });
        const index = new OperationIndex(loadOperations());
        const outcome = index.search((keywords as string[]).join(" "), {
          ...(product ? { product } : {}),
          ...(opts.method ? { method: String(opts.method) } : {}),
          ...(opts.tag ? { tag: String(opts.tag) } : {}),
        });
        const rows = outcome.hits.slice(0, limit).map(({ op }) => {
          const reason = gateReason(op, { ...rt.config, allowDestructive: true, allowBilling: true });
          return {
            operation: op.name,
            method: op.method,
            path: op.path,
            summary: op.summary,
            tag: `${op.group} / ${op.tag}`,
            flags: flags(op),
            ...(reason ? { blocked: reason } : {}),
          };
        });
        if (outcome.partial) rt.info(rt.colors.dim("No operation matched every keyword; showing the closest matches."));
        rt.print(rows, {
          columns: [
            { header: "OPERATION", get: "operation", noTruncate: true },
            { header: "METHOD", get: "method" },
            { header: "SUMMARY", get: "summary" },
            { header: "FLAGS", get: (r: any) => (r.blocked ? `${r.flags ? `${r.flags}; ` : ""}blocked` : r.flags) },
          ],
          emptyText: "No matching operation.",
        });
      }),
    );

  sub(cli, program, "describe <operation>", "Show one operation: method, path, parameters, safety flags and an example `call`", [
    "parspack describe cdn_store_dns_record",
    "parspack describe server_initiate_a_vm_action -o json",
  ]).action(
    action(cli, async (rt, [name]) => {
      const op = rt.op(name);
      const blocked = blockedArgValues(op, { ...rt.config, allowDestructive: false, allowBilling: false });
      const details = operationDetails(op, rt.config, blocked.size > 0 ? { [op.argGate!.arg]: Object.fromEntries(blocked) } : undefined);
      if (rt.format !== "table" || rt.opts.query) {
        rt.print(details);
        return;
      }
      const c = rt.colors;
      const required = op.params.filter((p) => p.required && p.in !== "header");
      const example = [`parspack call ${op.name}`, ...required.map((p) => `--param ${p.name}=<${p.name}>`)].join(" ");
      rt.print({
        operation: op.name,
        product: `${op.group} / ${op.tag}`,
        request: `${op.method} ${op.server}${op.path}`,
        summary: op.summary,
        flags: flags(op) || "-",
        ...(op.returns ? { returns: op.returns } : {}),
        ...(op.pagination ? { pagination: `${op.pagination.page}${op.pagination.perPage ? `, ${op.pagination.perPage}` : ""} (use --all)` } : {}),
        ...(op.argGate ? { risky_values: `${op.argGate.arg}: destructive ${op.argGate.destructive.join(", ") || "-"}; billable ${op.argGate.billable.join(", ") || "-"}` } : {}),
      });
      rt.io.stdout.write(`\n${c.bold("Parameters")}\n`);
      const props = op.inputSchema.properties;
      rt.print(
        op.params.map((p) => ({ name: p.name, in: p.in, required: p.required, type: typeOf(props[p.name]), description: props[p.name]?.description ?? "" })),
        {
          columns: [
            { header: "NAME", get: "name", noTruncate: true },
            { header: "IN", get: "in" },
            { header: "REQ", get: (r: any) => (r.required ? "*" : "") },
            { header: "TYPE", get: "type" },
            { header: "DESCRIPTION", get: "description" },
          ],
          emptyText: "(none)",
        },
      );
      rt.io.stdout.write(`\n${c.bold("Example")}\n  ${example}\n`);
      if (op.params.some((p) => p.in === "body" && (typeOf(props[p.name]).includes("object") || typeOf(props[p.name]).includes("[]")))) {
        rt.io.stdout.write(`  ${c.dim("Nested bodies: --data @body.json (or --param a.b=1, --param 'list=[1,2]')")}\n`);
      }
    }),
  );

  sub(cli, program, "call <operation>", "Call any of the 490 operations by id (see `parspack search`); the same safety rules apply", [
    "parspack call server_list_all_vms --all",
    "parspack call cdn_index_dns_record --param zone_uuid=123e4567-e89b-12d3-a456-426614174000",
    "parspack call cdn_store_dns_record --data @record.json --dry-run",
    "cat body.json | parspack call hosting_create_cron_job --param host_id=abc123 --data -",
  ])
    .option("-p, --param <key=value>", "argument (repeatable); dotted keys nest, values are parsed as JSON when possible, key:=value keeps a string", collect, [])
    .option("-d, --data <json|@file|->", "arguments as a JSON object (inline, @file.json, or - for stdin); --param values override it")
    .option("--max-pages <n>", "with --all: stop after this many pages", "100")
    .action(
      action(cli, async (rt, [name], opts) => {
        const op = rt.op(name);
        let args: Record<string, unknown> = {};
        if (opts.data !== undefined) {
          const data = await readJsonData(rt.io, String(opts.data));
          if (!isObj(data)) throw usageError("--data must be a JSON object of arguments.");
          args = data;
        }
        Object.assign(args, parseParams(opts.param ?? []));
        if (rt.opts.all && op.method === "GET") {
          const { items } = await rt.list(op.name, args, { maxPages: int(opts.maxPages, "--max-pages", { min: 1, max: 1000 }) });
          rt.print(items);
          return;
        }
        const result = await rt.execute(op.name, args, {
          ...(QUOTES[op.name] ? { quote: QUOTES[op.name] } : {}),
          target: String(op.params.filter((p) => p.in === "path").map((p) => args[p.name]).filter((v) => v !== undefined).pop() ?? op.name),
        });
        if (result.dryRun) {
          rt.printDryRun([result.dryRun]);
          throw new Stop(0);
        }
        if (rt.opts.wait && op.name === "server_initiate_a_vm_action") {
          const waited = await waitForVmAction(rt, String(args.id ?? ""), result.data);
          rt.print(waited ?? result.data);
          return;
        }
        const data = result.data ?? { ok: true, status: result.status };
        const list = rt.format === "table" && !rt.opts.query ? extractList(data) : undefined;
        rt.print(list && op.method === "GET" ? list.items : data);
      }),
    );
}
