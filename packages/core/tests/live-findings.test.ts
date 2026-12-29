/**
 * TASK5 §2: error hints and timeouts for failures seen against the live API.
 */
import { describe, expect, it } from "vitest";
import {
  callApi,
  colorEnabled,
  DEFAULT_TIMEOUT_MS,
  loadConfig,
  networkHint,
  OPERATION_TIMEOUT_MS,
  operationsByName,
  PARAM_NOTES,
  requestTimeoutMs,
  statusHint,
  type Env,
  type FetchLike,
  type OperationDef,
} from "../src/index.js";
import { minimalArgs } from "./schema.js";

const op = (name: string): OperationDef => {
  const found = operationsByName().get(name);
  if (!found) throw new Error(`no operation ${name}`);
  return found;
};
const config = (env: Env = {}) =>
  loadConfig({ PARSPACK_API_TOKEN: "live_findings_token_0123", PARSPACK_PAAS_API_KEY: "live_findings_paas_key", PARSPACK_MAX_RETRIES: "0", ...env });
const answer = (status: number, body: unknown): FetchLike => async () => Response.json(body, { status });

const HOST_ORDER = op("hosting_create_host_order");
const CDN_ORDER = op("cdn_order");
const PAAS = [...operationsByName().values()].find((o) => o.product === "paas" && o.method === "GET")!;
const CDN_RATE_LIMIT = op("cdn_store_rate_limit_rule");

describe("hosting order: 403 that is a pricing rule", () => {
  const expected = "Orders under 150,000 T must use a quarterly or longer billing cycle; choose a bigger config or a longer period";

  it.each([
    { message: "The billing cycle must be at least Quarterly for orders under 150000 Toman." },
    { message: "Order amount is under 150000; billing cycle must be at least quarterly" },
    { status: "error", message: "Validation failed", errors: { billing_cycle: ["must be at least Quarterly"] } },
  ])("%j", (body) => {
    const hint = statusHint(HOST_ORDER, 403, body);
    expect(hint).toContain(expected);
    expect(hint).not.toMatch(/Permission denied/);
  });

  it("a real permission 403 keeps the permission hint", () => {
    expect(statusHint(HOST_ORDER, 403, { message: "This action is unauthorized." })).toMatch(/^Permission denied/);
  });

  it("appears in the error of callApi", async () => {
    const res = await callApi(HOST_ORDER, minimalArgs(HOST_ORDER), config(), {
      fetch: answer(403, { status: "error", message: "Billing cycle should be at least Quarterly for orders under 150000 T" }),
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain(`Hint: ${expected}`);
  });
});

describe("PaaS 464 Project Not Found", () => {
  const expected = "Create a PaaS project (namespace) first. The API needs the owner user_id; create it in the Parspack panel if you don't know it.";

  it("hint for the non-standard status 464 and for the message on another status", async () => {
    expect(statusHint(PAAS, 464, { message: "Project Not Found." })).toBe(expected);
    expect(statusHint(PAAS, 404, { message: "Project Not Found." })).toBe(expected);
    expect(statusHint(PAAS, 464, "Project Not Found.")).toBe(expected);
    const res = await callApi(PAAS, minimalArgs(PAAS), config(), { fetch: answer(464, { message: "Project Not Found." }) });
    expect(res.status).toBe(464);
    expect(res.error).toContain(`Hint: ${expected}`);
  });

  it("not for other products, nor for auth failures", () => {
    expect(statusHint(op("server_list_all_vms"), 404, { message: "Project Not Found." })).not.toBe(expected);
    expect(statusHint(PAAS, 401, { message: "Project Not Found." })).toMatch(/^Authentication failed/);
  });
});

describe("401 from an IP outside the token's allowed IPs", () => {
  it("the 401 hint names the IP allowlist (found on a real deployment: 401, not 403)", () => {
    const hint = statusHint(op("server_list_all_vms"), 401, { message: "Unauthenticated." })!;
    expect(hint).toMatch(/^Authentication failed/);
    expect(hint).toContain("if your token has allowed IPs, add this assistant's IP");
    expect(hint).toContain("401, not 403");
    expect(statusHint(op("server_list_all_vms"), 403, { message: "Forbidden" })).toContain("gets 401, not 403");
  });
});

describe("cdn_order 422: one apex A or CNAME record", () => {
  it("hint names the @ record in `records`, and the field errors stay listed", () => {
    const hint = statusHint(CDN_ORDER, 422, { message: "There must be one apex A or CNAME record", errors: { records: ["There must be one apex A or CNAME record"] } })!;
    expect(hint).toMatch(/include an A or CNAME record with host "@" in `records`/);
    expect(hint).toContain("- records: There must be one apex A or CNAME record");
    expect(statusHint(CDN_ORDER, 422, { message: "There must be one apex A or CNAME record" })).not.toContain("\n");
  });

  it("other 422s keep the generic validation hint", () => {
    expect(statusHint(CDN_ORDER, 422, { errors: { domain: ["The domain field is required."] } })).toMatch(/^Validation failed. Fix these fields/);
  });

  it("the records argument documents the apex rule", () => {
    const description = String((CDN_ORDER.inputSchema.properties as any).records.description);
    expect(description).toContain(PARAM_NOTES.cdn_order!.records);
    expect(description).toMatch(/exactly one apex record: an A or CNAME record with host "@"/);
  });
});

describe('CDN 400 "Operation failed!"', () => {
  const expected = "Parspack returned no details; this may be a plan limit (rate limiting may need a paid plan) or an API bug.";

  it.each([{ message: "Operation failed!" }, { success: false, message: "Operation failed", errors: [] }, "Operation failed!"])("%j", (body) => {
    expect(statusHint(CDN_RATE_LIMIT, 400, body)).toBe(expected);
  });

  it("other 400s and other products keep the generic hint", () => {
    expect(statusHint(CDN_RATE_LIMIT, 400, { message: "The value field is invalid." })).toMatch(/^Bad request/);
    expect(statusHint(op("server_list_all_vms"), 400, { message: "Operation failed!" })).toMatch(/^Bad request/);
  });
});

describe("long billable orders: timeout and the 'may have been applied' warning", () => {
  it("cdn_order and hosting_create_host_order default to 120 s; others keep the default", () => {
    expect(OPERATION_TIMEOUT_MS).toEqual({ cdn_order: 120_000, hosting_create_host_order: 120_000 });
    expect(requestTimeoutMs(CDN_ORDER, config())).toBe(120_000);
    expect(requestTimeoutMs(HOST_ORDER, config())).toBe(120_000);
    expect(requestTimeoutMs(op("server_list_all_vms"), config())).toBe(DEFAULT_TIMEOUT_MS);
  });

  it("PARSPACK_TIMEOUT_MS, when set, applies to every operation (shorter or longer)", () => {
    expect(requestTimeoutMs(CDN_ORDER, config({ PARSPACK_TIMEOUT_MS: "10000" }))).toBe(10_000);
    expect(requestTimeoutMs(HOST_ORDER, config({ PARSPACK_TIMEOUT_MS: "300000" }))).toBe(300_000);
    // A hand-built config with a larger timeout keeps it.
    expect(requestTimeoutMs(CDN_ORDER, { timeoutMs: 200_000 })).toBe(200_000);
  });

  it("a billable POST that times out says the request may have been applied", async () => {
    const timeout: FetchLike = async () => {
      throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    };
    const res = await callApi(CDN_ORDER, minimalArgs(CDN_ORDER), config(), { fetch: timeout });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("timed out after 120000 ms");
    expect(res.error).toMatch(/The request may have been applied; check before retrying/);
    expect(res.error).toContain("so nothing is ordered twice");
    const host = await callApi(HOST_ORDER, minimalArgs(HOST_ORDER), config(), { fetch: timeout });
    expect(host.error).toMatch(/may have been applied; check before retrying/);
  });

  it("reads do not get the warning", () => {
    expect(networkHint(op("server_list_all_vms"), new Error("x"), true)).not.toMatch(/may have been applied/);
  });
});

describe("colorEnabled (shared by parspack-cli and parspack-audit)", () => {
  it.each([
    [{}, true, false, true],
    [{}, false, false, false],
    [{}, true, true, false],
    [{ NO_COLOR: "1" }, true, false, false],
    [{ NO_COLOR: "1", FORCE_COLOR: "1" }, false, false, false],
    [{ FORCE_COLOR: "1" }, false, false, true],
    [{ FORCE_COLOR: "" }, false, false, true],
    [{ FORCE_COLOR: "0" }, true, false, false],
    [{ FORCE_COLOR: "false" }, true, false, false],
    [{ FORCE_COLOR: "1" }, false, true, false],
    [{ TERM: "dumb" }, true, false, false],
    [{ TERM: "dumb", FORCE_COLOR: "1" }, false, false, true],
  ] as const)("%j tty=%s --no-color=%s -> %s", (env, tty, flag, expected) => {
    expect(colorEnabled(env, { isTTY: tty }, flag)).toBe(expected);
  });
});
