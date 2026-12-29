/**
 * The prepare -> confirm protocol at the tool layer: previews for risky
 * calls, and the two tools that act on them (parspack_confirm,
 * parspack_cancel). The decision, the hashing and the store live in
 * @parspack/core (confirm.ts); this module builds the preview and runs the
 * confirmation checks in the order of DESIGN §4.2.5.
 */
import {
  argGateReason,
  briefError,
  buildRequest,
  callApi,
  callOp,
  ConfirmStore,
  credentialFingerprint,
  errorResult,
  gateReason,
  isObj,
  jsonResult,
  OPERATION_NOTES,
  previewRequest,
  quoteFor,
  redact,
  RequestError,
  requestHash,
  secretsFromEnv,
  vmIps,
  type Config,
  type CuratedContext,
  type CuratedDeps,
  type Dict,
  type DryRunRequest,
  type OperationDef,
  type Pending,
  type Quote,
  type RateLimiter,
  type Risk,
  type ToolResult,
} from "@parspack/core";
import type { ToolDefinition } from "./tools.js";

export const CONFIRM_TOOL = "parspack_confirm";
export const CANCEL_TOOL = "parspack_cancel";

export const UNKNOWN_TOKEN = "Unknown or expired confirmation token. Prepare the action again.";
export const PLAN_CHANGED = "The zone's records changed since the preview. Prepare again.";

/** Process-level dependencies shared by every request (one store and one limiter per process). */
export interface SharedDeps {
  confirmStore: ConfirmStore;
  limiter: RateLimiter;
}

/** Everything the protocol needs for one tool call. */
export interface ConfirmEnv {
  config: Config;
  /** Every operation in the catalog (gates decide what may run). */
  byName: ReadonlyMap<string, OperationDef>;
  deps: CuratedDeps;
  shared: SharedDeps;
  /** Owner of the tokens issued in this call (HMAC of the credentials). */
  tenantKey: string;
  /** Rate-limit key (tenant key, plus X-Parspack-User; or the client IP without a token). */
  bucket: string;
  /** Re-run a curated tool after its confirmation (only parspack_upsert_dns_record today). */
  runCurated?: (name: string, args: Record<string, unknown>, planHash: string) => Promise<ToolResult>;
}

/** What a curated tool passes when its plan needs confirmation. */
export interface CuratedPreview {
  name: string;
  args: Record<string, unknown>;
  planHash: string;
  /** Operation whose credential binds the token. */
  fpOperation: string;
  risk: Risk[];
  summary: string;
  plannedRequests: DryRunRequest[];
}

const RISK_TEXT: Record<Risk, string> = {
  billable: "Spends money: billing starts or an invoice is issued.",
  destructive: "Destructive: it deletes or overwrites something and cannot be undone.",
  disruptive: "Can take a site or service offline if the values are wrong.",
  write: "Changes the account (PARSPACK_CONFIRM_MODE=writes asks before every change).",
};

export function confirmToolDefinitions(): ToolDefinition[] {
  return [
    {
      name: CONFIRM_TOOL,
      title: "Confirm a previewed Parspack action",
      description:
        "Executes a risky Parspack action that an earlier call previewed (billable, destructive or otherwise risky calls return confirmation_required " +
        "and a confirmation_token instead of running). This is the only tool that executes such actions. Call it ONLY after you showed the preview to the " +
        "user and the user's next message explicitly approved THIS action; pass the token and the user's approving words verbatim in user_approval_quote. " +
        "A token works once, with the same credentials, from valid_after_seconds until expires_in_seconds after the preview. If the user declined or wants " +
        `a change, call ${CANCEL_TOOL} and prepare again.`,
      inputSchema: {
        type: "object",
        properties: {
          confirmation_token: { type: "string", description: "confirmation_token from the preview (cfm_…)." },
          user_approval_quote: {
            type: "string",
            minLength: 1,
            maxLength: 500,
            description: "The user's approving words, verbatim, from the message that answered the preview.",
          },
        },
        required: ["confirmation_token", "user_approval_quote"],
      },
      annotations: { title: "Confirm a previewed Parspack action", readOnlyHint: false, destructiveHint: true, openWorldHint: true },
      _meta: { "anthropic/requiresUserInteraction": true },
    },
    {
      name: CANCEL_TOOL,
      title: "Cancel a previewed Parspack action",
      description: "Discards a confirmation_token from a preview, so the previewed action can no longer be confirmed. Always answers cancelled: true.",
      inputSchema: {
        type: "object",
        properties: { confirmation_token: { type: "string", description: "confirmation_token from the preview (cfm_…)." } },
        required: ["confirmation_token"],
      },
      annotations: { title: "Cancel a previewed Parspack action", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
  ];
}

/** Refusal when this tenant has used up its non-read-only executions for the minute, or null. */
export function writeLimit(env: Pick<ConfirmEnv, "config" | "shared" | "bucket">): ToolResult | null {
  const wait = env.shared.limiter.consume("writes", env.bucket, env.config.rateWritesPerMin ?? 0);
  return wait > 0 ? errorResult(`Rate limit: too many changes from this session; wait ${wait} s.`) : null;
}

const fingerprintFor =
  (env: ConfirmEnv) =>
  (pending: Pending): string => {
    const op = env.byName.get(pending.fpOperation);
    return op ? credentialFingerprint(op, env.config.env, env.shared.confirmStore.secret) : "";
  };

function limits(config: Config): { ttlSeconds: number; minAgeMs: number; maxPending: number } {
  return { ttlSeconds: config.confirmTtlSeconds ?? 300, minAgeMs: config.confirmMinAgeMs ?? 3000, maxPending: config.confirmMaxPending ?? 20 };
}

/** Every token, key and secret of this config scrubbed from a result (defence in depth: none should be there). */
function scrubbed(env: ConfirmEnv, result: ToolResult): ToolResult {
  const secrets = secretsFromEnv(env.config.env);
  return { ...result, content: result.content.map((c) => ({ ...c, text: redact(c.text, secrets) })) };
}

function nextStep(quote: Quote | undefined): string {
  const price =
    quote === undefined
      ? ""
      : quote.status === "ok"
        ? "the exact price above, "
        : "that no automatic quote is available (look the price up first with the suggested operations and tell the user before asking), ";
  return (
    `STOP. Do not call ${CONFIRM_TOOL} yet. Show the user, in their language: what will be done, ${price}and what cannot be undone. ` +
    `Ask for an explicit yes. Only after the user's next message clearly approves THIS action, call ${CONFIRM_TOOL} with confirmation_token ` +
    `and the user's words in user_approval_quote. If the user declines or changes anything, call ${CANCEL_TOOL} and prepare again.`
  );
}

// ------------------------------------------------------------------- target

/** Values worth showing about the resource an action changes or destroys. */
const TARGET_KEYS = [
  "id",
  "uuid",
  "name",
  "status",
  "domain",
  "target_domain",
  "host",
  "hostname",
  "type",
  "ip",
  "ip_address",
  "size_slug",
  "plan",
  "created_at",
  "expire_at",
  "expires_at",
];

/** A short summary of a GET answer: the resource's name, status, ids, domain and IPs. */
export function summarizeTarget(body: unknown): Dict | null {
  let o: unknown = body;
  if (isObj(o) && isObj(o.data)) o = o.data;
  if (isObj(o)) {
    const payload = Object.keys(o).filter((k) => !["status", "message", "success", "code"].includes(k));
    if (payload.length === 1 && isObj(o[payload[0]!])) o = o[payload[0]!];
  }
  if (!isObj(o)) return null;
  const out: Dict = {};
  for (const key of TARGET_KEYS) {
    const v = o[key];
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[key] = v;
  }
  if (isObj(o.region) && (o.region.slug || o.region.name)) out.region = o.region.slug ?? o.region.name;
  const ips = vmIps(o);
  if (ips.length > 0) out.ips = ips;
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * For PUT, PATCH and DELETE: the side-effect-free GET with the identical path
 * (DELETE /vms/{id} -> GET /vms/{id}) shows what is about to change. Generic,
 * no per-operation code; a failure is reported as a note.
 */
async function readTarget(ctx: CuratedContext, op: OperationDef, args: Record<string, unknown>): Promise<{ target: Dict | null; note?: string }> {
  if (op.method === "POST" || op.method === "GET") return { target: null };
  const sibling = [...ctx.byName.values()].find(
    (o) => o.method === "GET" && o.readOnly && !o.pagination && o.path === op.path && o.server === op.server && o.name !== op.name,
  );
  if (!sibling) return { target: null };
  const pathArgs: Record<string, unknown> = {};
  for (const p of sibling.params.filter((x) => x.in === "path")) {
    const mine = op.params.find((x) => x.in === "path" && x.wire === p.wire);
    if (!mine || args[mine.name] === undefined) return { target: null };
    pathArgs[p.name] = args[mine.name];
  }
  const res = await callOp(ctx, sibling.name, pathArgs);
  if (!res.ok) return { target: null, note: `Could not read the current state with ${sibling.name}: ${briefError(res.error)}` };
  return { target: summarizeTarget(res.data) };
}

// ------------------------------------------------------------------ prepare

/** The preview of a risky operation call: nothing is sent except side-effect-free reads (quote, target). */
export async function prepareOperation(env: ConfirmEnv, op: OperationDef, args: Record<string, unknown>, risk: Risk[]): Promise<ToolResult> {
  const { config } = env;
  let built;
  try {
    built = buildRequest(op, args, config);
  } catch (error) {
    if (error instanceof RequestError) return errorResult(`${op.name}: ${error.message}`);
    throw error;
  }
  const ctx: CuratedContext = { config, byName: env.byName, deps: env.deps };
  const [quote, target] = await Promise.all([risk.includes("billable") ? quoteFor(ctx, op.name, args) : Promise.resolve(undefined), readTarget(ctx, op, args)]);
  const { token, pending } = env.shared.confirmStore.issue(
    {
      kind: "operation",
      name: op.name,
      args,
      requestHash: requestHash(built),
      fpOperation: op.name,
      credentialFp: credentialFingerprint(op, config.env, env.shared.confirmStore.secret),
      tenantKey: env.tenantKey,
      risk,
    },
    limits(config),
  );
  const notes = [...(OPERATION_NOTES[op.name] ?? []), ...(target.note ? [target.note] : [])];
  return scrubbed(
    env,
    jsonResult({
      confirmation_required: true,
      confirmation_token: token,
      expires_in_seconds: Math.round((pending.expiresAt - pending.createdAt) / 1000),
      valid_after_seconds: Math.ceil((pending.validAfter - pending.createdAt) / 1000),
      operation: op.name,
      risk,
      request: previewRequest(built),
      ...(quote ? { quote } : {}),
      impact: { summary: `${op.summary.replace(/\.$/, "")}. ${risk.map((r) => RISK_TEXT[r]).join(" ")}`, target: target.target, notes },
      next_step: nextStep(quote),
    }),
  );
}

/** The preview of a curated tool's plan (the DNS upsert when it deletes records, or every write in `writes` mode). */
export function prepareCurated(env: ConfirmEnv, preview: CuratedPreview): ToolResult {
  const op = env.byName.get(preview.fpOperation);
  const { token, pending } = env.shared.confirmStore.issue(
    {
      kind: "curated",
      name: preview.name,
      args: preview.args,
      requestHash: preview.planHash,
      fpOperation: preview.fpOperation,
      credentialFp: op ? credentialFingerprint(op, env.config.env, env.shared.confirmStore.secret) : "",
      tenantKey: env.tenantKey,
      risk: preview.risk,
    },
    limits(env.config),
  );
  return scrubbed(
    env,
    jsonResult({
      confirmation_required: true,
      confirmation_token: token,
      expires_in_seconds: Math.round((pending.expiresAt - pending.createdAt) / 1000),
      valid_after_seconds: Math.ceil((pending.validAfter - pending.createdAt) / 1000),
      operation: preview.name,
      risk: preview.risk,
      planned_requests: preview.plannedRequests,
      impact: { summary: `${preview.summary} ${preview.risk.map((r) => RISK_TEXT[r]).join(" ")}`, target: null, notes: [] },
      next_step: nextStep(undefined),
    }),
  );
}

// ------------------------------------------------------------ confirm/cancel

function text(result: ToolResult): string {
  return result.content.map((c) => c.text).join("\n");
}

/** parspack_confirm: the checks of DESIGN §4.2.5, in order; delete the entry, then send. */
export async function confirmAction(env: ConfirmEnv, args: Record<string, unknown>): Promise<ToolResult> {
  const { config } = env;
  const store = env.shared.confirmStore;
  const token = args.confirmation_token;
  if (typeof token !== "string" || token.trim() === "") return errorResult('Argument "confirmation_token" is required.');
  const quote = args.user_approval_quote;
  if (typeof quote !== "string" || quote.trim() === "") {
    return errorResult('Argument "user_approval_quote" is required: the user\'s approving words, verbatim. Ask the user first.');
  }
  if (quote.length > 500) return errorResult('"user_approval_quote" is longer than 500 characters; quote only the approving words.');

  // 1. Lookup, bound to this request's credential. Unknown, expired and foreign tokens look the same.
  const found = store.lookup(token, env.tenantKey, fingerprintFor(env));
  if (found.status === "rate_limited") return errorResult(`Rate limit: too many unknown confirmation tokens from this session; wait ${found.waitSeconds} s.`);
  if (found.status === "unknown") return errorResult(UNKNOWN_TOKEN);
  // 2. Minimum age: the entry stays.
  if (found.status === "too_early") {
    return errorResult(
      `Too early: this token becomes valid ${found.waitSeconds} s after the preview. It is meant to be used only after the user has read the preview and replied. Show the preview and wait for the user's answer.`,
    );
  }
  const pending = found.pending;

  if (pending.kind === "curated") {
    const reason = curatedReason(env, pending);
    if (reason) {
      store.take(pending);
      return errorResult(`${pending.name} is blocked: ${reason}. The confirmation was discarded; prepare again if it becomes available.`);
    }
    const limited = writeLimit(env);
    if (limited) return limited;
    if (!store.take(pending) || !env.runCurated) return errorResult(UNKNOWN_TOKEN);
    log(env, pending, quote);
    const result = await env.runCurated(pending.name, { ...pending.args }, pending.requestHash);
    if (result.isError) return result;
    return scrubbed(env, jsonResult({ confirmed: true, operation: pending.name, result: JSON.parse(text(result)) }, config.maxResponseChars));
  }

  const op = env.byName.get(pending.name);
  if (!op) {
    store.take(pending);
    return errorResult(`${pending.name} is no longer in the catalog. Prepare again.`);
  }
  // 3. Gates again, with this request's config (the tenant may be read-only now; the deny list may have changed).
  const reason = gateReason(op, config) ?? argGateReason(op, pending.args, config);
  if (reason) {
    store.take(pending);
    return errorResult(`${op.name} is blocked: ${reason}. The confirmation was discarded; prepare again if it becomes available.`);
  }
  // 4. The stored arguments must still build exactly the previewed request.
  let hash: string;
  try {
    hash = requestHash(buildRequest(op, { ...pending.args }, config));
  } catch (error) {
    if (!(error instanceof RequestError)) throw error;
    store.take(pending);
    return errorResult(`${op.name}: ${error.message}`);
  }
  if (hash !== pending.requestHash) {
    store.take(pending);
    return errorResult("The request changed since the preview (base URL or operation catalog). Prepare the action again.");
  }
  const limited = writeLimit(env);
  if (limited) return limited;
  // 5. Delete the entry, then send: single use holds even if the request times out.
  if (!store.take(pending)) return errorResult(UNKNOWN_TOKEN);
  log(env, pending, quote);
  const result = await callApi(op, { ...pending.args }, config, {
    ...(env.deps.fetch ? { fetch: env.deps.fetch } : {}),
    ...(env.deps.sleep ? { sleep: env.deps.sleep } : {}),
  });
  // 6. The usual (redacted) result, or the usual error.
  if (!result.ok) return errorResult(result.error ?? `${op.name}: request failed`);
  return scrubbed(
    env,
    jsonResult(
      {
        confirmed: true,
        operation: op.name,
        ...(result.dryRun ? { dry_run: true, request: result.dryRun } : { result: result.data ?? { status: result.status, ok: true, body: null } }),
        notes: [...(OPERATION_NOTES[op.name] ?? [])],
      },
      config.maxResponseChars,
    ),
  );
}

function curatedReason(env: ConfirmEnv, pending: Pending): string | null {
  const op = env.byName.get(pending.fpOperation);
  if (!op) return "operation missing from the catalog";
  return gateReason(op, env.config);
}

function log(env: ConfirmEnv, pending: Pending, quote: string): void {
  if (!env.config.debug) return;
  // The approval quote is the user's words: only its length is logged.
  process.stderr.write(
    `[parspack-mcp ${new Date().toISOString()}] confirm ${pending.name} (${pending.risk.join(",")}) approval_quote_length=${quote.length}${env.config.multiTenant ? ` [tenant ${env.tenantKey}]` : ""}\n`,
  );
}

/** parspack_cancel: discard the entry when it belongs to this credential; always the same answer. */
export function cancelAction(env: ConfirmEnv, args: Record<string, unknown>): ToolResult {
  env.shared.confirmStore.cancel(args.confirmation_token, fingerprintFor(env));
  return jsonResult({ cancelled: true });
}
