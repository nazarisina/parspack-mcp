/**
 * The prepare -> confirm protocol through the tool layer (DESIGN §4.2): every
 * risky call previews and sends no write; only parspack_confirm executes,
 * once, the exact previewed request, for the same credential, inside its
 * time window. Mocked fetch and an injected clock; no live token.
 */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { canonicalJson, CONFIRM_TOKEN_PATTERN, needsConfirmation, QUOTE_SOURCES, type Env, type OperationDef } from "@parspack/core";
import { minimalArgs } from "../../core/tests/schema.js";
import { CANCEL_TOOL, CONFIRM_TOOL, PLAN_CHANGED, UNKNOWN_TOKEN } from "../src/confirmation.js";
import { createSharedDeps, createToolset } from "../src/tools.js";
import { config, mockFetch, op, operations, type RecordedCall } from "./helpers.js";

const TOKEN_A = "canary_confirm_tenant_A_9d1f";
const TOKEN_B = "canary_confirm_tenant_B_4c7e";
const ZONE = "123e4567-e89b-12d3-a456-426614174000";
const QUOTE = "yes, go ahead";

const text = (r: { content: { text: string }[] }) => r.content.map((c) => c.text).join("\n");
const parse = (r: { content: { text: string }[] }): any => JSON.parse(text(r));

const RISKY: Env = { PARSPACK_CONFIRM_MODE: "risky", PARSPACK_ALLOW_BILLING: "true", PARSPACK_ALLOW_DESTRUCTIVE: "true", PARSPACK_MAX_RETRIES: "0" };

/** One process: a shared store and limiter with a controllable clock; `session` builds one tenant's toolset. */
function harness(respond?: Parameters<typeof mockFetch>[0], base: Env = {}) {
  let clock = 1_700_000_000_000;
  const now = () => clock;
  const shared = createSharedDeps({}, { now });
  const mock = mockFetch(respond);
  const session = (token: string | undefined, env: Env = {}) =>
    createToolset(operations, config({ ...RISKY, ...base, ...(token ? { PARSPACK_API_TOKEN: token } : {}), ...env }), {
      fetch: mock.fetch,
      sleep: async () => {},
      now,
      shared,
    });
  return { shared, mock, session, advance: (ms: number) => (clock += ms), writes: () => mock.calls.filter((c) => c.method !== "GET") };
}

/** Full mode (the helpers' default): one tool per operation. */
const callOp = (tools: ReturnType<ReturnType<typeof harness>["session"]>, name: string, args: Record<string, unknown>) => tools.call(name, args);
const confirm = (tools: ReturnType<ReturnType<typeof harness>["session"]>, token: string, quote = QUOTE) =>
  tools.call(CONFIRM_TOOL, { confirmation_token: token, user_approval_quote: quote });

const VM_ARGS = { name: "web-1", region: "ir-thr-fr1", size: "LinuxVPS2", image: "ubuntu-24-04" };
const sizes = () => Response.json({ sizes: [{ slug: "LinuxVPS2", price_monthly: 110000 }], meta: { total: 1 } });
const vmRoutes = (call: RecordedCall) =>
  call.method === "GET" && call.url.pathname.endsWith("/sizes")
    ? sizes()
    : call.method === "POST"
      ? Response.json({ vm: { id: "vm-1", name: "web-1", status: "new" } }, { status: 202 })
      : Response.json({ status: "success" });

/** Arguments that make the call risky (the VM action is only risky for some types). */
function riskyArgs(o: OperationDef): Record<string, unknown> {
  const args = minimalArgs(o);
  if (o.name === "server_initiate_a_vm_action") args.type = "power_off";
  return args;
}

describe("prepare: nothing is written", () => {
  it("every billable and destructive operation returns a preview and sends only side-effect-free reads", async () => {
    const risky = operations.filter((o) => o.billable || o.destructive);
    expect(risky.length).toBeGreaterThan(90);
    for (const o of risky) {
      const h = harness();
      const tools = h.session(TOKEN_A);
      const args = riskyArgs(o);
      expect(needsConfirmation(o, args, config(RISKY)), o.name).not.toBeNull();
      const out = await callOp(tools, o.name, args);
      expect(out.isError, `${o.name}: ${text(out)}`).toBeFalsy();
      const preview = parse(out);
      expect(preview.confirmation_required, o.name).toBe(true);
      expect(preview.confirmation_token).toMatch(CONFIRM_TOKEN_PATTERN);
      expect(preview.operation).toBe(o.name);
      expect(preview.request.method).toBe(o.method);
      expect(preview.request.headers.Authorization ?? "Bearer [REDACTED]").toBe("Bearer [REDACTED]");
      expect(preview.next_step).toMatch(/^STOP\. Do not call parspack_confirm yet/);
      if (o.billable) expect(preview.quote, o.name).toBeDefined();
      for (const sent of h.mock.calls) {
        // Only GETs, or the POST pricing endpoint named in QUOTE_SOURCES.
        const source = QUOTE_SOURCES[o.name] ? op(QUOTE_SOURCES[o.name]!) : undefined;
        const isPricing = source !== undefined && sent.method === source.method && new RegExp(`${source.path.replace(/\{[^}]+\}/g, "[^/]+")}$`).test(sent.url.pathname);
        expect(sent.method === "GET" || isPricing, `${o.name} sent ${sent.method} ${sent.url.pathname}`).toBe(true);
      }
      expect(text(out)).not.toContain(TOKEN_A);
    }
  }, 60_000);

  it("a non-risky write runs directly; a VM reboot runs directly but power_off prepares", async () => {
    const h = harness();
    const tools = h.session(TOKEN_A);
    const reboot = await callOp(tools, "server_initiate_a_vm_action", { id: "v1", type: "reboot" });
    expect(parse(reboot).confirmation_required).toBeUndefined();
    expect(h.writes()).toHaveLength(1);
    const off = parse(await callOp(tools, "server_initiate_a_vm_action", { id: "v1", type: "power_off" }));
    expect(off.confirmation_required).toBe(true);
    expect(off.risk).toEqual(["destructive"]);
    expect(h.writes()).toHaveLength(1);
  });

  it("parspack_call_operation prepares too (compact mode)", async () => {
    const h = harness(vmRoutes);
    const tools = h.session(TOKEN_A, { PARSPACK_TOOL_MODE: "compact" });
    const preview = parse(await tools.call("parspack_call_operation", { operation: "server_create_a_new_vm", arguments: VM_ARGS }));
    expect(preview.confirmation_required).toBe(true);
    expect(preview.quote).toMatchObject({ status: "ok", lines: [{ amount: 110000 }], source_operation: "server_list_all_vm_sizes" });
    expect(preview.impact.notes.length).toBeGreaterThan(0);
    expect(h.writes()).toEqual([]);
  });

  it("a request that cannot be built is an error, not a preview", async () => {
    const h = harness();
    const out = await callOp(h.session(TOKEN_A), "server_destroy_an_existing_vm", {});
    expect(out.isError).toBe(true);
    expect(h.shared.confirmStore.size()).toBe(0);
  });

  it("DELETE and PUT previews show the current target from the GET with the same path", async () => {
    const h = harness((call) =>
      call.method === "GET" && call.url.pathname.endsWith("/vms/vm-9")
        ? Response.json({ vm: { id: "vm-9", name: "db-1", status: "active", region: { slug: "fra" }, networks: { v4: [{ ip_address: "192.0.2.10" }] } } })
        : Response.json({ message: "nope" }, { status: 404 }),
    );
    const preview = parse(await callOp(h.session(TOKEN_A), "server_destroy_an_existing_vm", { id: "vm-9" }));
    expect(preview.impact.target).toMatchObject({ id: "vm-9", name: "db-1", status: "active", region: "fra", ips: ["192.0.2.10"] });
    const h2 = harness(() => Response.json({ message: "gone" }, { status: 404 }));
    const missing = parse(await callOp(h2.session(TOKEN_A), "server_destroy_an_existing_vm", { id: "vm-9" }));
    expect(missing.impact.target).toBeNull();
    expect(missing.impact.notes.join(" ")).toMatch(/Could not read the current state/);
  });

  it("dry-run calls return the dry-run shape, not a confirmation", async () => {
    const h = harness();
    const out = parse(await callOp(h.session(TOKEN_A, { PARSPACK_DRY_RUN: "true" }), "server_create_a_new_vm", VM_ARGS));
    expect(out.confirmation_required).toBeUndefined();
    expect(out.dry_run).toBe(true);
    expect(h.mock.calls).toEqual([]);
  });
});

describe("confirm", () => {
  async function prepared(h = harness(vmRoutes)) {
    const tools = h.session(TOKEN_A);
    const preview = parse(await callOp(tools, "server_create_a_new_vm", VM_ARGS));
    return { h, tools, preview, token: preview.confirmation_token as string };
  }

  it("executes exactly the previewed request, once", async () => {
    const { h, tools, preview, token } = await prepared();
    h.advance(3000);
    const done = parse(await confirm(tools, token));
    expect(done).toMatchObject({ confirmed: true, operation: "server_create_a_new_vm", result: { vm: { id: "vm-1" } } });
    expect(done.notes.length).toBeGreaterThan(0);
    const [write] = h.writes();
    expect(h.writes()).toHaveLength(1);
    expect(write!.url.toString()).toBe(preview.request.url);
    expect(canonicalJson(write!.body)).toBe(canonicalJson(preview.request.body));
    expect(write!.headers.Authorization).toBe(`Bearer ${TOKEN_A}`);
    // Replay fails closed.
    const again = await confirm(tools, token);
    expect(again.isError).toBe(true);
    expect(text(again)).toBe(UNKNOWN_TOKEN);
    expect(h.writes()).toHaveLength(1);
  });

  it("too early: refused, the entry stays; usable once the minimum age has passed", async () => {
    const { h, tools, token } = await prepared();
    h.advance(1000);
    const early = await confirm(tools, token);
    expect(text(early)).toMatch(/^Too early: this token becomes valid 2 s after/);
    expect(h.shared.confirmStore.size()).toBe(1);
    h.advance(2000);
    expect(parse(await confirm(tools, token)).confirmed).toBe(true);
  });

  it("expires after the TTL", async () => {
    const { h, tools, token } = await prepared();
    h.advance(300_000);
    expect(text(await confirm(tools, token))).toBe(UNKNOWN_TOKEN);
    expect(h.writes()).toEqual([]);
  });

  it("is bound to the tenant: B gets the unknown-token answer, A can still confirm", async () => {
    const { h, tools, token } = await prepared();
    h.advance(3000);
    const b = h.session(TOKEN_B);
    expect(text(await confirm(b, token))).toBe(UNKNOWN_TOKEN);
    await b.call(CANCEL_TOOL, { confirmation_token: token });
    expect(h.session(undefined).tools.map((t) => t.name)).toContain(CONFIRM_TOOL);
    expect(text(await confirm(h.session(undefined), token))).toBe(UNKNOWN_TOKEN);
    expect(h.writes()).toEqual([]);
    expect(parse(await confirm(tools, token)).confirmed).toBe(true);
    expect(h.writes()[0]!.headers.Authorization).toBe(`Bearer ${TOKEN_A}`);
  });

  it("a different credential for the same product (per-product token) does not match", async () => {
    const { h, token } = await prepared();
    h.advance(3000);
    const other = h.session(TOKEN_A, { PARSPACK_SERVER_TOKEN: "canary_server_only_77" });
    expect(text(await confirm(other, token))).toBe(UNKNOWN_TOKEN);
  });

  it("tampered tokens and bad arguments fail closed", async () => {
    const { h, tools, token } = await prepared();
    h.advance(3000);
    const flipped = token.slice(0, -1) + (token.endsWith("0") ? "1" : "0");
    expect(text(await confirm(tools, flipped))).toBe(UNKNOWN_TOKEN);
    expect(text(await confirm(tools, token.toLowerCase()))).toBe(UNKNOWN_TOKEN);
    expect(text(await tools.call(CONFIRM_TOOL, { confirmation_token: token }))).toMatch(/user_approval_quote" is required/);
    expect(text(await tools.call(CONFIRM_TOOL, { confirmation_token: token, user_approval_quote: "  " }))).toMatch(/is required/);
    expect(text(await tools.call(CONFIRM_TOOL, { confirmation_token: token, user_approval_quote: "y".repeat(501) }))).toMatch(/longer than 500/);
    expect(text(await tools.call(CONFIRM_TOOL, { user_approval_quote: QUOTE }))).toMatch(/confirmation_token" is required/);
    expect(h.writes()).toEqual([]);
    expect(parse(await confirm(tools, token)).confirmed).toBe(true);
  });

  it("five unknown tokens a minute, then lookups are refused", async () => {
    const { h, tools, token } = await prepared();
    h.advance(3000);
    for (let i = 0; i < 5; i++) expect(text(await confirm(tools, `cfm_${"0".repeat(19)}${i}`))).toBe(UNKNOWN_TOKEN);
    expect(text(await confirm(tools, token))).toMatch(/^Rate limit: too many unknown confirmation tokens/);
    h.advance(60_000);
    // A refused lookup never reached the entry; it is still valid until its TTL.
    expect(parse(await confirm(tools, token)).confirmed).toBe(true);
  });

  it("gates are checked again: a now read-only tenant cannot confirm, and the entry is discarded", async () => {
    const { h, token } = await prepared();
    h.advance(3000);
    const readOnly = h.session(TOKEN_A, { PARSPACK_READ_ONLY: "true" });
    expect(readOnly.tools.map((t) => t.name)).not.toContain(CONFIRM_TOOL);
    expect(text(await confirm(readOnly, token))).toMatch(/not available in read-only mode/);
    const noBilling = h.session(TOKEN_A, { PARSPACK_ALLOW_BILLING: "false" });
    expect(text(await confirm(noBilling, token))).toMatch(/is blocked: .*PARSPACK_ALLOW_BILLING.*discarded/);
    expect(h.shared.confirmStore.size()).toBe(0);
    expect(h.writes()).toEqual([]);
  });

  it("a changed base URL changes the request hash: refused", async () => {
    const { h, token } = await prepared();
    h.advance(3000);
    const moved = h.session(TOKEN_A, { PARSPACK_BASE_URL_SERVER: "http://127.0.0.1:9" });
    expect(text(await confirm(moved, token))).toMatch(/The request changed since the preview/);
    expect(h.writes()).toEqual([]);
  });

  it("the write rate limit applies at confirmation", async () => {
    const h = harness(vmRoutes, { PARSPACK_RATE_WRITES_PER_MIN: "1" });
    const tools = h.session(TOKEN_A);
    expect(parse(await callOp(tools, "server_initiate_a_vm_action", { id: "v1", type: "reboot" })).confirmation_required).toBeUndefined();
    const { confirmation_token } = parse(await callOp(tools, "server_create_a_new_vm", VM_ARGS));
    h.advance(3000);
    expect(text(await confirm(tools, confirmation_token))).toMatch(/^Rate limit: too many changes/);
    expect(h.shared.confirmStore.size()).toBe(1);
    h.advance(60_000);
    expect(parse(await confirm(tools, confirmation_token)).confirmed).toBe(true);
  });

  it("an API failure after confirmation is the usual error; the token is spent", async () => {
    const h = harness((call) => (call.method === "GET" ? sizes() : Response.json({ message: "insufficient balance" }, { status: 402 })));
    const tools = h.session(TOKEN_A);
    const { confirmation_token } = parse(await callOp(tools, "server_create_a_new_vm", VM_ARGS));
    h.advance(3000);
    const failed = await confirm(tools, confirmation_token);
    expect(failed.isError).toBe(true);
    expect(text(failed)).toMatch(/insufficient balance/);
    expect(text(await confirm(tools, confirmation_token))).toBe(UNKNOWN_TOKEN);
    expect(h.writes()).toHaveLength(1);
  });

  it("re-preparing the same call replaces the old token; MAX_PENDING evicts the oldest", async () => {
    const h = harness(vmRoutes, { PARSPACK_CONFIRM_MAX_PENDING: "2" });
    const tools = h.session(TOKEN_A);
    const first = parse(await callOp(tools, "server_create_a_new_vm", VM_ARGS)).confirmation_token;
    const second = parse(await callOp(tools, "server_create_a_new_vm", VM_ARGS)).confirmation_token;
    expect(h.shared.confirmStore.size()).toBe(1);
    h.advance(1);
    const third = parse(await callOp(tools, "server_create_a_new_vm", { ...VM_ARGS, name: "web-2" })).confirmation_token;
    h.advance(1);
    parse(await callOp(tools, "server_create_a_new_vm", { ...VM_ARGS, name: "web-3" }));
    expect(h.shared.confirmStore.size()).toBe(2);
    h.advance(3000);
    expect(text(await confirm(tools, first))).toBe(UNKNOWN_TOKEN);
    expect(text(await confirm(tools, second))).toBe(UNKNOWN_TOKEN);
    expect(parse(await confirm(tools, third)).confirmed).toBe(true);
  });

  it("cancel discards the token and always answers cancelled", async () => {
    const { h, tools, token } = await prepared();
    expect(parse(await tools.call(CANCEL_TOOL, { confirmation_token: token }))).toEqual({ cancelled: true });
    expect(parse(await tools.call(CANCEL_TOOL, { confirmation_token: "nonsense" }))).toEqual({ cancelled: true });
    h.advance(3000);
    expect(text(await confirm(tools, token))).toBe(UNKNOWN_TOKEN);
  });

  it("property: executions never exceed confirmations, and at most one per token", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom("A", "B", "early", "cancelB", "tamper"), { minLength: 1, maxLength: 12 }), async (steps) => {
        const { h, tools, token } = await prepared();
        const b = h.session(TOKEN_B);
        let ok = 0;
        for (const step of steps) {
          if (step === "early") continue;
          h.advance(1000);
          const t = step === "tamper" ? token.replace(/.$/, (c) => (c === "Z" ? "Y" : "Z")) : token;
          if (step === "cancelB") await b.call(CANCEL_TOOL, { confirmation_token: t });
          else {
            const r = await confirm(step === "B" ? b : tools, t);
            if (!r.isError) ok++;
          }
        }
        expect(h.writes().length).toBe(ok);
        expect(ok).toBeLessThanOrEqual(1);
      }),
      { numRuns: 40 },
    );
  });
});

describe("modes", () => {
  it("off: no confirm tools and risky calls run directly (0.1.x behaviour)", async () => {
    const h = harness(vmRoutes, { PARSPACK_CONFIRM_MODE: "off" });
    const tools = h.session(TOKEN_A);
    expect(tools.tools.map((t) => t.name)).not.toContain(CONFIRM_TOOL);
    expect(text(await tools.call(CONFIRM_TOOL, { confirmation_token: "x", user_approval_quote: "y" }))).toMatch(/Unknown tool/);
    expect(parse(await callOp(tools, "server_create_a_new_vm", VM_ARGS)).vm.id).toBe("vm-1");
    expect(tools.tools.find((t) => t.name === "server_destroy_an_existing_vm")!.annotations.destructiveHint).toBe(true);
  });

  it("risky: the confirm tool is the destructive one and asks for user interaction", () => {
    const tools = harness().session(TOKEN_A);
    const def = tools.tools.find((t) => t.name === CONFIRM_TOOL)!;
    expect(def.annotations.destructiveHint).toBe(true);
    expect(def._meta).toEqual({ "anthropic/requiresUserInteraction": true });
    expect(tools.tools.find((t) => t.name === CANCEL_TOOL)!.annotations.destructiveHint).toBe(false);
    expect(tools.tools.find((t) => t.name === "server_destroy_an_existing_vm")!.annotations.destructiveHint).toBe(false);
  });

  it("writes: every non-read-only call prepares", async () => {
    const h = harness(undefined, { PARSPACK_CONFIRM_MODE: "writes" });
    const preview = parse(await callOp(h.session(TOKEN_A), "server_initiate_a_vm_action", { id: "v1", type: "reboot" }));
    expect(preview).toMatchObject({ confirmation_required: true, risk: ["write"] });
    expect(h.writes()).toEqual([]);
  });

  it("disruptive operations (name servers, PaaS env vars) prepare in risky mode", async () => {
    const h = harness();
    const preview = parse(await callOp(h.session(TOKEN_A), "domain_update_name_servers", minimalArgs(op("domain_update_name_servers"))));
    expect(preview.risk).toContain("disruptive");
    expect(preview.impact.notes.join(" ")).toMatch(/.+/);
  });
});

describe("redaction in previews and confirmations", () => {
  it("secrets in arguments are masked in the preview, but sent as given after confirmation", async () => {
    const o = operations.find((x) => x.billable && JSON.stringify(x.inputSchema).includes('"password"'));
    if (!o) return;
    const h = harness();
    const tools = h.session(TOKEN_A);
    const args = { ...minimalArgs(o), password: "Sup3rS3cret-pw-42" };
    const out = await callOp(tools, o.name, args);
    expect(text(out)).not.toContain("Sup3rS3cret-pw-42");
    h.advance(3000);
    const done = await confirm(tools, parse(out).confirmation_token);
    expect(text(done)).not.toContain("Sup3rS3cret-pw-42");
  });

  it("an API answer that echoes the token is scrubbed in the confirmation result", async () => {
    const h = harness((call) => (call.method === "GET" ? sizes() : Response.json({ vm: { id: "vm-1" }, echo: call.headers.Authorization, private_key: "-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----" })));
    const tools = h.session(TOKEN_A);
    const { confirmation_token } = parse(await callOp(tools, "server_create_a_new_vm", VM_ARGS));
    h.advance(3000);
    const done = text(await confirm(tools, confirmation_token));
    expect(done).not.toContain(TOKEN_A);
    expect(done).not.toContain("BEGIN OPENSSH PRIVATE KEY-----\nabc");
    expect(done).toContain("[REDACTED]");
  });
});

describe("parspack_upsert_dns_record under confirmation", () => {
  function dnsAccount() {
    const state = { records: [{ content: "192.0.2.1" }, { content: "192.0.2.2" }] };
    const mock = (call: RecordedCall) => {
      if (call.url.pathname.endsWith(`/zones/${ZONE}/dns-records`) && call.method === "GET") {
        return Response.json({ success: true, data: [{ zone: "example.com", host: "www", type: "A", ttl: 600, proxy: "direct", records: state.records }] });
      }
      return Response.json({ success: true, data: [] });
    };
    return { state, mock };
  }
  const shrink = { zone: ZONE, host: "www", type: "A", content: "192.0.2.1" };

  it("a shrinking replace (DELETE) prepares with the planned requests, and executes the plan on confirm", async () => {
    const acct = dnsAccount();
    const h = harness(acct.mock);
    const tools = h.session(TOKEN_A);
    const preview = parse(await tools.call("parspack_upsert_dns_record", shrink));
    expect(preview).toMatchObject({ confirmation_required: true, operation: "parspack_upsert_dns_record", risk: ["destructive"] });
    expect(preview.planned_requests.map((r: { method: string }) => r.method)).toEqual(["DELETE", "PUT"]);
    expect(h.writes()).toEqual([]);
    h.advance(3000);
    const done = parse(await confirm(tools, preview.confirmation_token));
    expect(done).toMatchObject({ confirmed: true, operation: "parspack_upsert_dns_record", result: { action: "replaced" } });
    expect(h.writes().map((w) => w.method)).toEqual(["DELETE", "PUT"]);
    expect(text(await confirm(tools, preview.confirmation_token))).toBe(UNKNOWN_TOKEN);
  });

  it("refuses when the zone changed between preview and confirm", async () => {
    const acct = dnsAccount();
    const h = harness(acct.mock);
    const tools = h.session(TOKEN_A);
    const preview = parse(await tools.call("parspack_upsert_dns_record", shrink));
    acct.state.records = [{ content: "192.0.2.1" }, { content: "192.0.2.7" }];
    h.advance(3000);
    const out = await confirm(tools, preview.confirmation_token);
    expect(out.isError).toBe(true);
    expect(text(out)).toBe(PLAN_CHANGED);
    expect(h.writes()).toEqual([]);
  });

  it("a non-destructive upsert runs directly; destructive gating still applies first", async () => {
    const acct = dnsAccount();
    const h = harness(acct.mock);
    const grow = parse(await h.session(TOKEN_A).call("parspack_upsert_dns_record", { zone: ZONE, host: "www", type: "A", mode: "append", content: "192.0.2.3" }));
    expect(grow.action).toBe("appended");
    const blocked = await h.session(TOKEN_A, { PARSPACK_ALLOW_DESTRUCTIVE: "false" }).call("parspack_upsert_dns_record", shrink);
    expect(text(blocked)).toContain("PARSPACK_ALLOW_DESTRUCTIVE");
  });

  it("writes mode prepares every upsert; a curated confirm loses its gate when destructive is turned off", async () => {
    const acct = dnsAccount();
    const h = harness(acct.mock, { PARSPACK_CONFIRM_MODE: "writes" });
    const preview = parse(await h.session(TOKEN_A).call("parspack_upsert_dns_record", { zone: ZONE, host: "www", type: "A", mode: "append", content: "192.0.2.3" }));
    expect(preview.risk).toEqual(["write"]);
    const shrinkPreview = parse(await h.session(TOKEN_A).call("parspack_upsert_dns_record", shrink));
    h.advance(3000);
    expect(parse(await confirm(h.session(TOKEN_A), preview.confirmation_token)).result.action).toBe("appended");
    const off = await confirm(h.session(TOKEN_A, { PARSPACK_ALLOW_DESTRUCTIVE: "false", PARSPACK_DENY_OPERATIONS: "cdn_delete_dns_record_v2" }), shrinkPreview.confirmation_token);
    expect(off.isError).toBe(true);
  });
});

describe("parspack_wait_for_action", () => {
  it("caps timeout_seconds at PARSPACK_MAX_WAIT_SECONDS", async () => {
    const h = harness(() => Response.json({ action: { id: 1, status: "completed" } }), { PARSPACK_MAX_WAIT_SECONDS: "5" });
    const out = parse(await h.session(TOKEN_A).call("parspack_wait_for_action", { action_id: "1", timeout_seconds: 600 }));
    expect(JSON.stringify(out)).toMatch(/timeout_capped|5/);
  });
});
