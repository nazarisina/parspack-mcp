/**
 * 0.2.0 core pieces: tenant headers and isolation helpers, the confirmation
 * store, the rate limiter, the quote registry and the new config variables.
 * No live token: every API answer comes from a routed mock fetch.
 */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  assertMultiTenantConfig,
  bucketKey,
  canonicalJson,
  CONFIRM_INCLUDE,
  CONFIRM_TOKEN_PATTERN,
  ConfigError,
  ConfirmStore,
  credentialFingerprint,
  credentialsFromEnv,
  DEFAULT_CREDENTIAL_HINT,
  generateConfirmToken,
  isLoopback,
  loadConfig,
  loadOperations,
  modeDefaults,
  needsConfirmation,
  normalizeTokenValue,
  operationsByName,
  parseTenantHeaders,
  QUOTE_PROVIDERS,
  QUOTE_SOURCES,
  quoteFor,
  RateLimiter,
  requestHash,
  sanitizedEnv,
  TenantHeaderError,
  tenantKey,
  tldOf,
  UNQUOTED,
  withTenant,
  buildRequest,
  type CuratedContext,
  type Env,
  type FetchLike,
  type PendingInput,
} from "../src/index.js";

const operations = loadOperations();
const byName = operationsByName();
const SECRET = Buffer.alloc(32, 7);

// ------------------------------------------------------------------- tenant

describe("tenant headers", () => {
  it("maps the generic and every per-product header to its env slot", () => {
    const t = parseTenantHeaders(
      {
        "x-parspack-token": "generic_token_1",
        "x-parspack-token-server": "server_token_1",
        "x-parspack-token-cdn": "cdn_token_1",
        "x-parspack-token-ssl": "ssl_token_1",
        "x-parspack-token-domain": "domain_token_1",
        "x-parspack-token-hosting": "hosting_token_1",
        "x-parspack-token-paas": "paas_token_1",
      },
      { authorizationIsToken: false },
    );
    expect(t.credentials).toEqual({
      PARSPACK_API_TOKEN: "generic_token_1",
      PARSPACK_SERVER_TOKEN: "server_token_1",
      PARSPACK_CDN_TOKEN: "cdn_token_1",
      PARSPACK_SSL_TOKEN: "ssl_token_1",
      PARSPACK_DOMAIN_TOKEN: "domain_token_1",
      PARSPACK_HOSTING_TOKEN: "hosting_token_1",
      PARSPACK_PAAS_TOKEN: "paas_token_1",
    });
    expect(t.readOnly).toBe(false);
  });

  it("strips Bearer, trims, and treats empty values and unresolved templates as absent", () => {
    expect(normalizeTokenValue("  Bearer abc123  ", "x")).toBe("abc123");
    expect(normalizeTokenValue("bearer   abc123", "x")).toBe("abc123");
    for (const absent of ["", "   ", "Bearer ", "{{PARSPACK_TOKEN}}", "${PARSPACK_TOKEN}", "<your-token>", undefined]) {
      expect(normalizeTokenValue(absent, "x")).toBeUndefined();
    }
  });

  it("treats the 'no token' words -, none, ندارم and نیست as absent (trimmed, any case)", () => {
    const utf8AsLatin1 = (s: string) => Buffer.from(s, "utf8").toString("latin1");
    for (const absent of ["-", " - ", "none", "NONE", " None ", "Bearer -", "ندارم", " نیست ", utf8AsLatin1("ندارم"), utf8AsLatin1("نیست")]) {
      expect(normalizeTokenValue(absent, "x")).toBeUndefined();
    }
    for (const present of ["--", "none1", "-abc", "nonexistent_token"]) {
      expect(normalizeTokenValue(present, "x")).toBe(present);
    }
    const t = parseTenantHeaders(
      {
        "x-parspack-token": "generic_token_1",
        "x-parspack-token-server": "-",
        "x-parspack-token-cdn": "None",
        "x-parspack-token-ssl": utf8AsLatin1("ندارم"),
        "x-parspack-token-domain": " - ",
        "x-parspack-token-hosting": "",
        "x-parspack-token-paas": "paas_token_1",
      },
      { authorizationIsToken: false },
    );
    expect(t.credentials).toEqual({ PARSPACK_API_TOKEN: "generic_token_1", PARSPACK_PAAS_TOKEN: "paas_token_1" });
    expect(parseTenantHeaders({ authorization: "Bearer -" }, { authorizationIsToken: true }).credentials).toEqual({});
  });

  it("rejects oversize and non-header-safe values with an error naming the header, not the value", () => {
    const long = "a".repeat(4097);
    expect(() => normalizeTokenValue(long, "x-parspack-token")).toThrow(TenantHeaderError);
    expect(() => normalizeTokenValue(long, "x-parspack-token")).toThrow(/x-parspack-token is longer than 4096/);
    expect(normalizeTokenValue("a".repeat(4096), "x")).toHaveLength(4096);
    for (const bad of ["abc\r\nX-Evil: 1", "abc\ndef", "توکن", "abc\u0000"]) {
      try {
        normalizeTokenValue(bad, "x-parspack-token-cdn");
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(TenantHeaderError);
        expect((error as Error).message).toContain("x-parspack-token-cdn");
        expect((error as Error).message).not.toContain(bad);
      }
    }
  });

  it("uses Authorization only as an alias in open deployments, and only without X-Parspack-Token", () => {
    const h = { authorization: "Bearer auth_token_1" };
    expect(parseTenantHeaders(h, { authorizationIsToken: true }).credentials).toEqual({ PARSPACK_API_TOKEN: "auth_token_1" });
    expect(parseTenantHeaders(h, { authorizationIsToken: false }).credentials).toEqual({});
    expect(parseTenantHeaders({ ...h, "x-parspack-token": "explicit_1" }, { authorizationIsToken: true }).credentials).toEqual({
      PARSPACK_API_TOKEN: "explicit_1",
    });
  });

  it("read-only narrows only on the exact value true; lang and user are bounded", () => {
    expect(parseTenantHeaders({ "x-parspack-read-only": "true" }, { authorizationIsToken: false }).readOnly).toBe(true);
    expect(parseTenantHeaders({ "x-parspack-read-only": " TRUE " }, { authorizationIsToken: false }).readOnly).toBe(true);
    for (const v of ["false", "1", "yes", "garbage", ""]) {
      expect(parseTenantHeaders({ "x-parspack-read-only": v }, { authorizationIsToken: false }).readOnly).toBe(false);
    }
    const t = parseTenantHeaders({ "x-parspack-lang": "FA", "x-parspack-user": "u".repeat(300) }, { authorizationIsToken: false });
    expect(t.lang).toBe("fa");
    expect(t.user).toHaveLength(200);
    expect(parseTenantHeaders({ "x-parspack-lang": "de" }, { authorizationIsToken: false }).lang).toBeUndefined();
    expect(parseTenantHeaders({ "x-parspack-token": ["first_1", "second_1"] }, { authorizationIsToken: false }).credentials.PARSPACK_API_TOKEN).toBe(
      "first_1",
    );
  });

  it("withTenant drops every server-side secret and can only narrow", () => {
    const base = loadConfig({ PARSPACK_ALLOW_BILLING: "true", PARSPACK_HTTP_AUTH_TOKEN: "gateway_secret_1", PARSPACK_SOME_PASSWORD: "pw_123456" });
    expect(sanitizedEnv({ PARSPACK_API_TOKEN: "x", PATH: "/bin", PARSPACK_DB_PASSWORD: "y", PARSPACK_SHOW_SECRETS: "false" })).toEqual({
      PATH: "/bin",
      PARSPACK_SHOW_SECRETS: "false",
    });
    const t = withTenant(base, { credentials: { PARSPACK_CDN_TOKEN: "cdn_tok_1" }, readOnly: true, lang: "en" }, "abcd");
    expect(t.env.PARSPACK_CDN_TOKEN).toBe("cdn_tok_1");
    expect(t.env.PARSPACK_HTTP_AUTH_TOKEN).toBeUndefined();
    expect(t.env.PARSPACK_SOME_PASSWORD).toBeUndefined();
    expect(t.readOnly).toBe(true);
    expect(t.allowBilling).toBe(true);
    expect(t.lang).toBe("en");
    expect(t.tenantKey).toBe("abcd");
    expect(base.env.PARSPACK_CDN_TOKEN).toBeUndefined();
    expect(withTenant(loadConfig({ PARSPACK_READ_ONLY: "true" }), { credentials: {}, readOnly: false }).readOnly).toBe(true);
  });

  it("tenant keys are stable, order-independent, distinct per credential set, and reveal nothing", () => {
    const a = tenantKey({ PARSPACK_API_TOKEN: "canary_A", PARSPACK_CDN_TOKEN: "c" }, SECRET);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(tenantKey({ PARSPACK_CDN_TOKEN: "c", PARSPACK_API_TOKEN: "canary_A" }, SECRET)).toBe(a);
    expect(tenantKey({ PARSPACK_API_TOKEN: "canary_B", PARSPACK_CDN_TOKEN: "c" }, SECRET)).not.toBe(a);
    expect(tenantKey({ PARSPACK_API_TOKEN: "canary_A", PARSPACK_CDN_TOKEN: "c" }, Buffer.alloc(32, 8))).not.toBe(a);
    expect(a).not.toContain("canary");
    expect(bucketKey(a)).toBe(a);
    expect(bucketKey(a, "u1")).toBe(`${a}|u1`);
    expect(credentialsFromEnv({ PARSPACK_API_TOKEN: " Bearer t1 ", PARSPACK_SSL_API_KEY: "k1", OTHER: "x", PARSPACK_CDN_TOKEN: "" })).toEqual({
      PARSPACK_API_TOKEN: "t1",
      PARSPACK_SSL_API_KEY: "k1",
    });
  });

  it("credential fingerprints follow the credential the operation would use", () => {
    const vm = byName.get("server_create_a_new_vm")!;
    const generic = credentialFingerprint(vm, { PARSPACK_API_TOKEN: "t1" }, SECRET);
    expect(credentialFingerprint(vm, { PARSPACK_API_TOKEN: "t1", PARSPACK_CDN_TOKEN: "other" }, SECRET)).toBe(generic);
    expect(credentialFingerprint(vm, { PARSPACK_API_TOKEN: "t2" }, SECRET)).not.toBe(generic);
    expect(credentialFingerprint(vm, { PARSPACK_API_TOKEN: "t1", PARSPACK_SERVER_TOKEN: "s1" }, SECRET)).not.toBe(generic);
    expect(credentialFingerprint(vm, {}, SECRET)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("refuses unsafe multi-tenant startups and accepts the safe ones", () => {
    const mt = (env: Env) => loadConfig({ PARSPACK_MULTI_TENANT: "true", PARSPACK_TRANSPORT: "http", ...env });
    const refuse = (env: Env, pattern: RegExp) => {
      const c = mt(env);
      expect(() => assertMultiTenantConfig(c, c.env)).toThrow(ConfigError);
      expect(() => assertMultiTenantConfig(c, c.env)).toThrow(pattern);
    };
    refuse({ PARSPACK_API_TOKEN: "x" }, /remove PARSPACK_API_TOKEN/);
    refuse({ PARSPACK_CDN_TOKEN: "cdn_token_long" }, /PARSPACK_CDN_TOKEN/);
    refuse({ PARSPACK_SHOW_SECRETS: "true" }, /SHOW_SECRETS/);
    refuse({ PARSPACK_TRANSPORT: "stdio" }, /HTTP transport/);
    refuse({ PARSPACK_CONFIRM_MODE: "off" }, /CONFIRM_MODE=off/);
    refuse({ PARSPACK_HTTP_HOST: "0.0.0.0" }, /refuses to listen on 0\.0\.0\.0/);
    const ok = [
      {},
      { PARSPACK_HTTP_HOST: "0.0.0.0", PARSPACK_HTTP_AUTH_TOKEN: "gateway_secret_1" },
      { PARSPACK_HTTP_HOST: "0.0.0.0", PARSPACK_HTTP_ALLOW_OPEN: "true" },
      { PARSPACK_CONFIRM_SECRET: "ab".repeat(32), PARSPACK_API_TOKEN: "  " },
    ];
    for (const env of ok) {
      const c = mt(env);
      expect(() => assertMultiTenantConfig(c, c.env)).not.toThrow();
    }
    const single = loadConfig({ PARSPACK_API_TOKEN: "x" });
    expect(() => assertMultiTenantConfig(single)).not.toThrow();
  });

  it("recognizes loopback hosts", () => {
    for (const h of ["127.0.0.1", "127.1.2.3", "localhost", "::1", "[::1]", "LOCALHOST"]) expect(isLoopback(h)).toBe(true);
    for (const h of ["0.0.0.0", "10.0.0.1", "::", "example.com", "128.0.0.1"]) expect(isLoopback(h)).toBe(false);
  });
});

// ------------------------------------------------------------------- config

describe("0.2.0 configuration", () => {
  it("defaults: confirmation risky, limits off in single-user mode and on in multi-tenant mode", () => {
    const c = loadConfig({});
    expect(c.confirmMode).toBe("risky");
    expect(c.confirmTtlSeconds).toBe(300);
    expect(c.confirmMinAgeMs).toBe(3000);
    expect(c.confirmMaxPending).toBe(20);
    expect(c.multiTenant).toBe(false);
    expect(c.credentialHint).toBeUndefined();
    expect(c.maxWaitSeconds).toBe(3600);
    expect(c.rateCallsPerMin).toBe(0);
    const m = loadConfig({ PARSPACK_MULTI_TENANT: "true" });
    expect(m.credentialHint).toBe(DEFAULT_CREDENTIAL_HINT);
    expect([m.maxWaitSeconds, m.rateCallsPerMin, m.rateWritesPerMin, m.rateAnonPerMin, m.maxConcurrent, m.maxConcurrentPerTenant]).toEqual([
      120, 60, 20, 30, 64, 4,
    ]);
    expect(modeDefaults(false).maxConcurrent).toBe(0);
  });

  it("parses every new variable and rejects out-of-range values", () => {
    const c = loadConfig({
      PARSPACK_CONFIRM_MODE: "WRITES",
      PARSPACK_CONFIRM_TTL_SECONDS: "60",
      PARSPACK_CONFIRM_MIN_AGE_MS: "0",
      PARSPACK_CONFIRM_MAX_PENDING: "3",
      PARSPACK_CONFIRM_SECRET: "0f".repeat(32),
      PARSPACK_CREDENTIAL_HINT: "Ask the admin for a <product> token",
      PARSPACK_MAX_WAIT_SECONDS: "30",
      PARSPACK_RATE_CALLS_PER_MIN: "5",
      PARSPACK_RATE_WRITES_PER_MIN: "2",
      PARSPACK_RATE_ANON_PER_MIN: "0",
      PARSPACK_MAX_CONCURRENT: "8",
      PARSPACK_MAX_CONCURRENT_PER_TENANT: "1",
      PARSPACK_TRUST_PROXY: "true",
      PARSPACK_HTTP_ALLOW_OPEN: "true",
    });
    expect(c).toMatchObject({
      confirmMode: "writes",
      confirmTtlSeconds: 60,
      confirmMinAgeMs: 0,
      confirmMaxPending: 3,
      credentialHint: "Ask the admin for a <product> token",
      maxWaitSeconds: 30,
      rateCallsPerMin: 5,
      rateWritesPerMin: 2,
      rateAnonPerMin: 0,
      maxConcurrent: 8,
      maxConcurrentPerTenant: 1,
      trustProxy: true,
      httpAllowOpen: true,
    });
    expect(c.confirmSecret).toBe("0f".repeat(32));
    const bad: Env[] = [
      { PARSPACK_CONFIRM_MODE: "maybe" },
      { PARSPACK_CONFIRM_TTL_SECONDS: "10" },
      { PARSPACK_CONFIRM_TTL_SECONDS: "901" },
      { PARSPACK_CONFIRM_MIN_AGE_MS: "30001" },
      { PARSPACK_CONFIRM_MAX_PENDING: "0" },
      { PARSPACK_CONFIRM_SECRET: "short" },
      { PARSPACK_CONFIRM_SECRET: "zz".repeat(32) },
      { PARSPACK_MAX_WAIT_SECONDS: "0" },
      { PARSPACK_RATE_CALLS_PER_MIN: "-1" },
      { PARSPACK_MULTI_TENANT: "perhaps" },
    ];
    for (const env of bad) expect(() => loadConfig(env), JSON.stringify(env)).toThrow(ConfigError);
  });

  it("the credential hint replaces the missing-token error and names the product", () => {
    const noArgs = (product: string) => operations.find((o) => o.product === product && o.readOnly && buildable(o))!;
    const buildable = (o: (typeof operations)[number]) => {
      try {
        buildRequest(o, {}, loadConfig({ PARSPACK_API_TOKEN: "t_123456" }));
        return true;
      } catch {
        return false;
      }
    };
    const c = loadConfig({ PARSPACK_MULTI_TENANT: "true" });
    expect(() => buildRequest(noArgs("cdn"), {}, c)).toThrow(/cdn/);
    const custom = loadConfig({ PARSPACK_CREDENTIAL_HINT: "Set a <product> token in the portal" });
    expect(() => buildRequest(noArgs("ssl"), {}, custom)).toThrow("Set a ssl token in the portal");
    expect(() => buildRequest(noArgs("ssl"), {}, loadConfig({}))).not.toThrow("Set a");
  });
});

// ------------------------------------------------------------ confirmation

describe("needsConfirmation", () => {
  const vm = byName.get("server_create_a_new_vm")!;
  const action = byName.get("server_initiate_a_vm_action")!;

  it("off: never; risky: billable, destructive and disruptive; writes: every write", () => {
    const off = loadConfig({ PARSPACK_CONFIRM_MODE: "off" });
    const risky = loadConfig({});
    const writes = loadConfig({ PARSPACK_CONFIRM_MODE: "writes" });
    expect(needsConfirmation(vm, {}, off)).toBeNull();
    expect(needsConfirmation(vm, {}, risky)).toContain("billable");
    expect(needsConfirmation(action, { type: "reboot" }, risky)).toBeNull();
    expect(needsConfirmation(action, { type: "power_off" }, risky)).toContain("destructive");
    expect(needsConfirmation(action, { type: "resize" }, risky)).toContain("billable");
    for (const name of CONFIRM_INCLUDE) expect(needsConfirmation(byName.get(name)!, {}, risky)).toContain("disruptive");
    const plainWrite = operations.find((o) => !o.readOnly && !o.billable && !o.destructive && !CONFIRM_INCLUDE.includes(o.name) && o.method === "POST")!;
    expect(needsConfirmation(plainWrite, {}, risky)).toBeNull();
    expect(needsConfirmation(plainWrite, {}, writes)).toEqual(["write"]);
    const read = operations.find((o) => o.readOnly)!;
    expect(needsConfirmation(read, {}, writes)).toBeNull();
  });

  it("dry-run calls need no confirmation (they send nothing)", () => {
    expect(needsConfirmation(vm, {}, loadConfig({ PARSPACK_DRY_RUN: "true" }))).toBeNull();
  });

  it("every billable and destructive operation needs confirmation in risky mode", () => {
    const risky = loadConfig({});
    for (const op of operations.filter((o) => o.billable || o.destructive)) {
      const r = needsConfirmation(op, op.name === "server_initiate_a_vm_action" ? { type: "power_off" } : {}, risky);
      expect(r, op.name).not.toBeNull();
    }
  });
});

describe("canonical hashing and tokens", () => {
  it("canonical JSON sorts keys recursively and drops undefined", () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: undefined }], c: null } })).toBe('{"a":{"c":null,"d":[3,{"z":1}]},"b":1}');
    expect(canonicalJson([undefined, "x"])).toBe('[null,"x"]');
    expect(canonicalJson(undefined)).toBe("null");
  });

  it("key order does not change a hash; any value change does (property)", () => {
    fc.assert(
      fc.property(fc.dictionary(fc.string({ maxLength: 6 }), fc.jsonValue()), (obj) => {
        const reversed = Object.fromEntries(Object.entries(obj).reverse());
        expect(canonicalJson(reversed)).toBe(canonicalJson(obj));
        const body = JSON.stringify(obj);
        const h = requestHash({ method: "POST", url: "https://x/y", body });
        expect(requestHash({ method: "POST", url: "https://x/y", body: JSON.stringify(reversed) })).toBe(h);
        expect(requestHash({ method: "POST", url: "https://x/y", body: JSON.stringify({ ...obj, __extra: 1 }) })).not.toBe(h);
        expect(requestHash({ method: "PUT", url: "https://x/y", body })).not.toBe(h);
      }),
      { numRuns: 100 },
    );
  });

  it("tokens are cfm_ + 20 Crockford base32 characters and do not repeat", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const t = generateConfirmToken();
      expect(t).toMatch(CONFIRM_TOKEN_PATTERN);
      seen.add(t);
    }
    expect(seen.size).toBe(2000);
    expect(generateConfirmToken(() => Buffer.alloc(13, 0))).toBe(`cfm_${"0".repeat(20)}`);
    expect(generateConfirmToken(() => Buffer.alloc(13, 0xff))).toBe(`cfm_${"Z".repeat(20)}`);
  });
});

describe("ConfirmStore", () => {
  const limits = { ttlSeconds: 300, minAgeMs: 3000, maxPending: 20 };
  const input = (over: Partial<PendingInput> = {}): PendingInput => ({
    kind: "operation",
    name: "server_create_a_new_vm",
    args: { name: "web-1", nested: { a: [1] } },
    requestHash: "h1",
    fpOperation: "server_create_a_new_vm",
    credentialFp: "fpA",
    tenantKey: "tenantA",
    risk: ["billable"],
    ...over,
  });
  const fpA = () => "fpA";
  const fpB = () => "fpB";

  function store(maxFailuresPerMinute = 5) {
    let clock = 1_000_000;
    const s = new ConfirmStore({ now: () => clock, maxFailuresPerMinute, secret: SECRET });
    return { s, advance: (ms: number) => (clock += ms) };
  }

  it("is single-use, honours the minimum age, and keeps the entry when too early", () => {
    const { s, advance } = store();
    const { token, pending } = s.issue(input(), limits);
    expect(token).toMatch(CONFIRM_TOKEN_PATTERN);
    const early = s.lookup(token, "tenantA", fpA);
    expect(early).toMatchObject({ status: "too_early", waitSeconds: 3 });
    advance(3000);
    const ok = s.lookup(token, "tenantA", fpA);
    expect(ok.status).toBe("ok");
    expect(s.take(pending)).toBe(true);
    expect(s.take(pending)).toBe(false);
    expect(s.lookup(token, "tenantA", fpA).status).toBe("unknown");
  });

  it("expires after its TTL", () => {
    const { s, advance } = store();
    const { token } = s.issue(input(), limits);
    advance(299_999);
    expect(s.lookup(token, "tenantA", fpA).status).toBe("ok");
    advance(1);
    expect(s.lookup(token, "tenantA", fpA).status).toBe("unknown");
    expect(s.size()).toBe(0);
  });

  it("is bound to the credential: another tenant gets 'unknown' and the owner can still use it", () => {
    const { s, advance } = store();
    const { token } = s.issue(input(), limits);
    advance(5000);
    expect(s.lookup(token, "tenantB", fpB).status).toBe("unknown");
    expect(s.lookup(token, "tenantA", fpA).status).toBe("ok");
    s.cancel(token, fpB);
    expect(s.size()).toBe(1);
    s.cancel(token, fpA);
    expect(s.size()).toBe(0);
  });

  it("tampered tokens fail closed; non-string tokens are unknown", () => {
    const { s, advance } = store(1000);
    const { token } = s.issue(input(), limits);
    advance(5000);
    const flipped = token.slice(0, -1) + (token.endsWith("0") ? "1" : "0");
    for (const t of [flipped, token.toLowerCase(), `${token}0`, token.slice(4), 42, null, undefined, { token }]) {
      expect(s.lookup(t, "tenantA", fpA).status).toBe("unknown");
    }
    expect(s.lookup(` ${token} `, "tenantA", fpA).status).toBe("ok");
  });

  it("stores a frozen copy of the arguments", () => {
    const { s } = store();
    const args = { name: "web-1", nested: { a: [1] } };
    const { pending } = s.issue(input({ args }), limits);
    args.nested.a.push(2);
    expect(pending.args).toEqual({ name: "web-1", nested: { a: [1] } });
    expect(Object.isFrozen(pending.args)).toBe(true);
    expect(Object.isFrozen((pending.args.nested as { a: number[] }).a)).toBe(true);
  });

  it("re-preparing the same request replaces the old token; the oldest beyond MAX_PENDING are evicted", () => {
    const { s, advance } = store();
    const first = s.issue(input(), limits);
    const second = s.issue(input(), limits);
    advance(5000);
    expect(s.lookup(first.token, "tenantA", fpA).status).toBe("unknown");
    expect(s.lookup(second.token, "tenantA", fpA).status).toBe("ok");
    const tokens: string[] = [];
    for (let i = 0; i < 5; i++) {
      advance(1);
      tokens.push(s.issue(input({ requestHash: `r${i}` }), { ...limits, maxPending: 3 }).token);
    }
    expect(s.size("tenantA")).toBe(3);
    advance(5000);
    expect(s.lookup(tokens[0], "tenantA", fpA).status).toBe("unknown");
    expect(s.lookup(tokens[4], "tenantA", fpA).status).toBe("ok");
    s.issue(input({ tenantKey: "tenantB", credentialFp: "fpB" }), { ...limits, maxPending: 1 });
    expect(s.size("tenantB")).toBe(1);
    expect(s.size("tenantA")).toBe(3);
  });

  it("limits failed lookups per tenant per minute, without affecting other tenants", () => {
    const { s, advance } = store(5);
    const { token } = s.issue(input(), limits);
    advance(5000);
    for (let i = 0; i < 5; i++) expect(s.lookup(`cfm_${"0".repeat(20)}`, "tenantA", fpA).status).toBe("unknown");
    const limited = s.lookup(token, "tenantA", fpA);
    expect(limited).toMatchObject({ status: "rate_limited" });
    expect(s.lookup(`cfm_${"0".repeat(20)}`, "tenantB", fpB).status).toBe("unknown");
    advance(60_000);
    expect(s.lookup(token, "tenantA", fpA).status).toBe("ok");
    expect(s.time()).toBeGreaterThan(0);
  });

  it("property: a token executes at most once however lookups and takes interleave", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("A", "B", "replay", "tamper"), { maxLength: 30 }), (ops) => {
        const { s, advance } = store(1000);
        const { token } = s.issue(input(), limits);
        advance(3000);
        let executed = 0;
        for (const op of ops) {
          // Always a different last character (a fixed replacement would equal the token 1 time in 32).
          const t = op === "tamper" ? token.replace(/.$/, (c) => (c === "X" ? "Y" : "X")) : token;
          const res = op === "B" ? s.lookup(t, "tenantB", fpB) : s.lookup(t, "tenantA", fpA);
          if (res.status === "ok" && s.take(res.pending)) executed++;
        }
        expect(executed).toBeLessThanOrEqual(1);
        expect(executed).toBe(ops.some((o) => o === "A" || o === "replay") ? 1 : 0);
      }),
    );
  });
});

// -------------------------------------------------------------- rate limits

describe("RateLimiter", () => {
  it("token bucket: allows the burst, then refills continuously", () => {
    let now = 0;
    const r = new RateLimiter({ now: () => now });
    for (let i = 0; i < 3; i++) expect(r.consume("calls", "k", 3)).toBe(0);
    expect(r.consume("calls", "k", 3)).toBe(20);
    expect(r.consume("calls", "other", 3)).toBe(0);
    expect(r.consume("writes", "k", 3)).toBe(0);
    now += 20_000;
    expect(r.consume("calls", "k", 3)).toBe(0);
    expect(r.consume("calls", "k", 3)).toBeGreaterThan(0);
    expect(r.consume("calls", "k", 0)).toBe(0);
  });

  it("concurrency: caps in-flight units per key; release is idempotent", () => {
    const r = new RateLimiter({ now: () => 0 });
    const one = r.acquire("k", 2)!;
    const two = r.acquire("k", 2)!;
    expect(r.acquire("k", 2)).toBeNull();
    expect(r.acquire("j", 2)).not.toBeNull();
    one();
    one();
    expect(r.acquire("k", 2)).not.toBeNull();
    two();
    expect(r.acquire("x", 0)).toBeTypeOf("function");
    r.acquire("x", 0)!();
  });

  it("drops idle buckets after ten minutes", () => {
    let now = 0;
    const r = new RateLimiter({ now: () => now });
    r.consume("calls", "a", 5);
    r.consume("calls", "b", 5);
    expect(r.size().buckets).toBe(2);
    now = 61_000;
    r.consume("calls", "a", 5);
    now = 11 * 60_000;
    r.consume("calls", "c", 5);
    expect(r.size().buckets).toBe(2);
    now = 30 * 60_000;
    r.consume("calls", "d", 5);
    expect(r.size()).toEqual({ buckets: 1, inFlight: 0 });
  });
});

// ------------------------------------------------------------------- quotes

type Handler = (url: URL, body: any) => unknown;

/** A fetch that answers by operation name (matched on method and path template). */
function routed(table: Record<string, Handler>): { fetch: FetchLike; sent: { method: string; url: URL; operation?: string }[] } {
  const routes = Object.entries(table).map(([name, handler]) => {
    const op = byName.get(name)!;
    const pattern = new RegExp(`${op.path.replace(/\{[^}]+\}/g, "[^/]+")}$`);
    return { name, method: op.method, pattern, handler };
  });
  const sent: { method: string; url: URL; operation?: string }[] = [];
  const fetch: FetchLike = async (raw, init) => {
    const url = new URL(raw);
    const method = String(init.method);
    const route = routes.find((r) => r.method === method && r.pattern.test(url.pathname));
    sent.push({ method, url, ...(route ? { operation: route.name } : {}) });
    if (!route) return Response.json({ message: "not found" }, { status: 404 });
    const out = route.handler(url, typeof init.body === "string" ? JSON.parse(init.body) : undefined);
    return out instanceof Response ? out : Response.json(out);
  };
  return { fetch, sent };
}

function quoteCtx(table: Record<string, Handler>, env: Env = {}) {
  const r = routed(table);
  const ctx: CuratedContext = {
    config: loadConfig({ PARSPACK_API_TOKEN: "quote_token_123", PARSPACK_MAX_RETRIES: "0", ...env }),
    byName,
    deps: { fetch: r.fetch, sleep: async () => {} },
  };
  return { ctx, sent: r.sent };
}

describe("quotes", () => {
  it("every billable operation has a provider or an UNQUOTED entry, and every source is a non-billable pricing read", () => {
    const quoted = new Set(QUOTE_PROVIDERS.map((p) => p.operation));
    for (const op of operations.filter((o) => o.billable)) {
      expect(quoted.has(op.name) || op.name in UNQUOTED, op.name).toBe(true);
    }
    for (const [operation, source] of Object.entries(QUOTE_SOURCES)) {
      expect(byName.has(operation), operation).toBe(true);
      const src = byName.get(source)!;
      expect(src, source).toBeDefined();
      expect(src.billable, source).toBe(false);
      expect(src.destructive, source).toBe(false);
      expect(quoted.has(operation), operation).toBe(true);
    }
    for (const entry of Object.values(UNQUOTED)) for (const s of entry.suggested) expect(byName.has(s), s).toBe(true);
  });

  it("VM create: price from the size list, multiplied by names[]; only the sizes GET is sent", async () => {
    const { ctx, sent } = quoteCtx({
      server_list_all_vm_sizes: () => ({ sizes: [{ slug: "S1", price_monthly: "110000", price_hourly: 150 }, { slug: "S2", price_monthly: 200000 }], meta: { total: 2 } }),
    });
    const q = await quoteFor(ctx, "server_create_a_new_vm", { size: "S1", names: ["a", "b"] });
    expect(q).toMatchObject({ status: "ok", currency: "T", source_operation: "server_list_all_vm_sizes", total: 220000 });
    expect(q.lines).toEqual([
      { label: "VM size S1 × 2", amount: 220000, period: "month" },
      { label: "VM size S1 × 2 (hourly rate)", amount: 300, period: "hour" },
    ]);
    expect(sent.every((s) => s.method === "GET")).toBe(true);
    expect((await quoteFor(ctx, "server_create_a_new_vm", { size: "S9" })).status).toBe("error");
    expect((await quoteFor(ctx, "server_create_a_new_vm", {})).message).toMatch(/no size slug/);
    expect(await quoteFor(ctx, "server_initiate_a_vm_action", { type: "resize", size: "S2" })).toMatchObject({ status: "ok", total: 200000 });
    expect((await quoteFor(ctx, "server_initiate_a_vm_action", { type: "snapshot" })).status).toBe("unavailable");
  });

  it("hosting quotes read the pricing endpoint's data fields", async () => {
    const { ctx, sent } = quoteCtx({
      hosting_get_host_order_price: () => ({ data: { products: [{ product_id: 7, payable: "163000.00" }], tlds: [{ tld: "ir", payable: 50000 }] } }),
      hosting_get_file_scan_price: () => ({ data: { price: 10000 } }),
      hosting_daily_backup_order_cost: () => ({ data: { cost: "180000 T" } }),
      hosting_modify_host_cost: () => ({ data: {} }),
    });
    expect(await quoteFor(ctx, "hosting_create_host_order", { data: { products: [] } })).toMatchObject({ status: "ok", total: 213000 });
    expect(await quoteFor(ctx, "hosting_start_new_file_scan", { host_id: 1, application: "x" })).toMatchObject({ lines: [{ label: "File scan", amount: 10000 }] });
    expect(await quoteFor(ctx, "hosting_daily_backup_order", { host_id: 1 })).toMatchObject({ lines: [{ amount: 180000 }] });
    const modify = await quoteFor(ctx, "hosting_modify_host", { serviceId: 1, product_id: 2, billing_cycle: "monthly", config_options: {} });
    expect(modify, JSON.stringify(modify)).toMatchObject({ status: "error", message: "the pricing answer has no amount" });
    expect(sent.map((s) => s.operation)).toEqual([
      "hosting_get_host_order_price",
      "hosting_get_file_scan_price",
      "hosting_daily_backup_order_cost",
      "hosting_modify_host_cost",
    ]);
  });

  it("domain quotes use the longest listed TLD and the requested period", async () => {
    const prices = { tld: { ir: { register: { "1": 50000, "5": 200000 }, renew: { "1": 45000 } }, "co.ir": { register: { "1": 30000 } }, com: { transfer: { "1": 900000 } } } };
    const { ctx } = quoteCtx({ domain_show_tld_pricing: () => ({ data: prices }) });
    expect(tldOf("Shop.Example.co.ir.", prices.tld)).toBe("co.ir");
    expect(tldOf("example.org", prices.tld)).toBeUndefined();
    const reg = await quoteFor(ctx, "domain_register_domain", { data: { domains: [{ domain: "a.ir", register_period: 5 }, { domain: "b.co.ir" }] } });
    expect(reg).toMatchObject({ status: "ok", total: 230000 });
    expect(await quoteFor(ctx, "domain_renew_domain", { domain: "a.ir" })).toMatchObject({ lines: [{ label: "renew a.ir", amount: 45000, period: "1 year" }] });
    expect(await quoteFor(ctx, "domain_transfer_domain", { data: { domains: [{ domain: "x.com" }] } })).toMatchObject({ status: "ok" });
    expect((await quoteFor(ctx, "domain_register_domain", { data: { domains: [{ domain: "a.org" }] } })).message).toMatch(/no register price for a\.org/);
    expect((await quoteFor(ctx, "domain_bulk_register_domain", {})).message).toMatch(/no domain/);
    expect((await quoteFor(ctx, "domain_renew_domain", {})).status).toBe("error");
  });

  it("unquoted operations say so and suggest reads; failures, gates and timeouts never throw", async () => {
    const unquotedName = Object.keys(UNQUOTED)[0]!;
    const { ctx } = quoteCtx({ server_list_all_vm_sizes: () => new Response("boom", { status: 500 }) });
    expect(await quoteFor(ctx, unquotedName, {})).toMatchObject({ status: "unavailable", suggested_operations: UNQUOTED[unquotedName]!.suggested });
    expect((await quoteFor(ctx, "not_an_operation", {})).message).toBe("No automatic quote for this operation.");
    expect((await quoteFor(ctx, "server_create_a_new_vm", { size: "S1" })).status).toBe("error");
    const ro = quoteCtx({}, { PARSPACK_PRODUCTS: "cdn" });
    expect((await quoteFor(ro.ctx, "domain_renew_domain", { domain: "a.ir" })).status).toBe("error");
    const slow: CuratedContext = { ...ctx, deps: { fetch: () => new Promise(() => {}) } };
    const timed = await quoteFor(slow, "domain_renew_domain", { domain: "a.ir" }, 20);
    expect(timed).toMatchObject({ status: "error", source_operation: "domain_show_tld_pricing" });
    expect(timed.message).toMatch(/longer than/);
    const throwing: CuratedContext = { ...ctx, byName: new Map([...byName, ["server_list_all_vm_sizes", undefined as never]]) };
    expect((await quoteFor(throwing, "server_create_a_new_vm", { size: "S1" })).status).toBe("error");
  });
});
