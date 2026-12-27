/**
 * Section 12.4: the read-only and secrecy guarantees. If any of these fail,
 * the auditor may be able to change or leak something; do not weaken them.
 */
import { mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { operationsByName, type OperationDef } from "@parspack/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUDIT_OPERATIONS, NEVER_CALL, allowlistViolation, assertAllowlist } from "../../src/client/allowlist.js";
import { createGuard } from "../../src/client/guard.js";
import { createLimiter } from "../../src/client/limiter.js";
import { GLOBAL_SECRET_KEYS, OPERATION_SECRET_KEYS, sanitize } from "../../src/client/sanitize.js";
import { runCli } from "../../src/cli/main.js";
import { render } from "../../src/report/index.js";
import { AuditAbort, FORMATS } from "../../src/types.js";
import { agencyScenario, mockAccount, zone } from "../helpers/account.js";
import { TOKEN, audit, fakeClock } from "../helpers/audit.js";
import { captureIo } from "../helpers/io.js";

const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });
const rel = (p: string): string => relative(SRC, p).replace(/\\/g, "/");

describe("1-2. allowlist and catalog assertions", () => {
  it("passes on the real catalog", () => {
    expect(() => assertAllowlist()).not.toThrow();
    expect(AUDIT_OPERATIONS).toHaveLength(28);
  });

  const doctored = (patch: Partial<OperationDef>): Map<string, OperationDef> => {
    const map = new Map(operationsByName());
    map.set("cdn_index_hsts", { ...map.get("cdn_index_hsts")!, ...patch });
    return map;
  };
  it.each([
    ["method POST", { method: "POST" }, /is POST, not GET/],
    ["readOnly false", { readOnly: false }, /not classified read-only/],
    ["destructive", { destructive: true }, /destructive/],
    ["billable", { billable: true }, /billable/],
  ] as const)("throws AuditAbort(safety) on a doctored entry: %s", (_, patch, message) => {
    let error: unknown;
    try {
      assertAllowlist(doctored(patch as Partial<OperationDef>));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(AuditAbort);
    expect((error as AuditAbort).kind).toBe("safety");
    expect((error as Error).message).toMatch(message);
  });

  it("throws on an operation missing from the catalog or listed in NEVER_CALL", () => {
    const map = new Map(operationsByName());
    map.delete("cdn_index_hsts");
    expect(() => assertAllowlist(map)).toThrow(/not in the operation catalog/);
    expect(allowlistViolation("ssl_get_ssl_certificate", operationsByName().get("ssl_get_ssl_certificate"))).toMatch(/NEVER_CALL/);
  });

  it("AUDIT_OPERATIONS and NEVER_CALL are disjoint, and every NEVER_CALL name exists", () => {
    const allowed = new Set<string>(AUDIT_OPERATIONS);
    for (const n of NEVER_CALL) {
      expect(allowed.has(n), n).toBe(false);
      expect(operationsByName().has(n), `stale NEVER_CALL entry ${n}`).toBe(true);
    }
    expect(new Set(AUDIT_OPERATIONS).size).toBe(AUDIT_OPERATIONS.length);
  });
});

describe("3. static scan of the sources", () => {
  const OP = /^(server|cdn|ssl|domain|hosting|paas)_[a-z0-9_]+$/;
  const literals = (text: string): string[] => [...text.matchAll(/(["'`])((?:server|cdn|ssl|domain|hosting|paas)_[a-z0-9_]+)\1/g)].map((m) => m[2]!);

  /** Literals that look like operation names but are vocabulary (a gap reason); each addition needs review. */
  const NOT_OPERATIONS = new Set(["server_error"]);

  it("collectors and client name only allowlisted operations", () => {
    const allowed = new Set<string>(AUDIT_OPERATIONS);
    const never = new Set<string>(NEVER_CALL);
    const catalog = operationsByName();
    const scanned = files(join(SRC, "collectors")).concat(files(join(SRC, "client")));
    expect(scanned.length).toBeGreaterThan(8);
    for (const name of NOT_OPERATIONS) expect(catalog.has(name)).toBe(false);
    for (const f of scanned) {
      for (const lit of literals(readFileSync(f, "utf8"))) {
        expect(OP.test(lit)).toBe(true);
        const ok = allowed.has(lit) || NOT_OPERATIONS.has(lit) || (rel(f) === "client/allowlist.ts" && never.has(lit));
        expect(ok, `${rel(f)} names ${lit}, which is not on the allowlist`).toBe(true);
      }
    }
  });

  it("no code outside client/ calls the API or imports the calling functions", () => {
    for (const f of files(SRC).filter((p) => !rel(p).startsWith("client/"))) {
      const text = readFileSync(f, "utf8");
      for (const call of ["callApi(", "callOp(", "listAll(", "executeOperation(", "fetch("]) expect(text.includes(call), `${rel(f)} contains ${call}`).toBe(false);
      for (const name of ["callApi", "callOp", "listAll", "executeOperation"]) {
        expect(new RegExp(`import[^;]*\\b${name}\\b[^;]*from`).test(text), `${rel(f)} imports ${name}`).toBe(false);
      }
    }
  });

  it("rules never import the client or the collectors", () => {
    for (const f of files(join(SRC, "rules"))) {
      expect(readFileSync(f, "utf8"), rel(f)).not.toMatch(/from\s+["'][./]*(client|collectors)\//);
    }
  });
});

describe("4. behaviour on the largest mocked account", () => {
  it("every request is a body-less GET to a Parspack base URL with the bearer token, never echoed", async () => {
    const { report, calls } = await audit(agencyScenario());
    expect(calls.length).toBeGreaterThan(50);
    for (const c of calls) {
      expect(c.method).toBe("GET");
      expect(c.body).toBeUndefined();
      expect(c.url).toMatch(/^https:\/\/my\.parspack\.com\//);
      expect(c.headers.Authorization ?? c.headers.authorization).toBe(`Bearer ${TOKEN}`);
      expect(c.operation && (AUDIT_OPERATIONS as readonly string[]).includes(c.operation)).toBe(true);
    }
    for (const format of FORMATS) {
      const text = render(format, report, { lang: "en", color: false, minSeverity: "info", sarifAnchor: ".parspack-audit.yml", verbose: true });
      expect(text).not.toContain(TOKEN);
    }
  });
});

describe("5. the fetch guard", () => {
  const make = () => {
    const calls: string[] = [];
    const clock = fakeClock();
    const guard = createGuard({
      inner: async (url) => {
        calls.push(url);
        return new Response("{}", { status: 200 });
      },
      allowedPrefixes: ["https://my.parspack.com/cdnapi"],
      limiter: createLimiter({ concurrency: 2, rps: 10, now: clock.now, sleep: clock.sleep }),
      maxRequests: 10,
      deadlineAt: clock.now() + 60_000,
      now: clock.now,
    });
    return { guard, calls };
  };

  it.each([
    ["POST", "https://my.parspack.com/cdnapi/external/api/v1/zones", { method: "POST" }],
    ["DELETE", "https://my.parspack.com/cdnapi/external/api/v1/zones/x", { method: "DELETE" }],
    ["a body", "https://my.parspack.com/cdnapi/external/api/v1/zones", { method: "GET", body: "{}" }],
    ["another host", "https://evil.example/cdnapi/external/api/v1/zones", { method: "GET" }],
    ["a prefix look-alike", "https://my.parspack.com/cdnapi.evil.example/x", { method: "GET" }],
  ])("refuses %s and records a violation", async (_, url, init) => {
    const { guard, calls } = make();
    await expect(guard.fetch(url, init as RequestInit)).rejects.toThrow(/safety guard/);
    expect(guard.violations).toHaveLength(1);
    expect(calls).toHaveLength(0);
  });

  it("lets a GET under the prefix through, without following redirects", async () => {
    const seen: RequestInit[] = [];
    const clock = fakeClock();
    const guard = createGuard({
      inner: async (_url, init) => {
        seen.push(init);
        return new Response("{}", { status: 200 });
      },
      allowedPrefixes: ["https://my.parspack.com/cdnapi/"],
      limiter: createLimiter({ concurrency: 1, rps: 5, now: clock.now, sleep: clock.sleep }),
      maxRequests: 10,
      deadlineAt: clock.now() + 1000,
      now: clock.now,
      timeoutMs: 1000,
    });
    const res = await guard.fetch("https://my.parspack.com/cdnapi/external/api/v1/zones", { method: "GET" });
    expect(res.status).toBe(200);
    expect(seen[0]!.redirect).toBe("manual");
    expect(seen[0]!.signal).toBeDefined();
    expect(guard.violations).toHaveLength(0);
    expect(guard.requests()).toBe(1);
  });
});

describe("6. core gating", () => {
  it("PARSPACK_DENY_OPERATIONS turns the fact into a denied gap and nothing is sent", async () => {
    const { report, calls } = await audit({ cdn: { zones: [zone("example.com")] } }, { products: ["cdn"], includeInventory: true }, { PARSPACK_API_TOKEN: TOKEN, PARSPACK_DENY_OPERATIONS: "cdn_index_hsts" });
    expect(calls.some((c) => c.operation === "cdn_index_hsts")).toBe(false);
    const z = report.inventory.resources!.find((r) => r.kind === "cdn.zone")!.data as { hsts: { ok: boolean; gap: { reason: string } } };
    expect(z.hsts).toMatchObject({ ok: false, gap: { reason: "denied" } });
    expect(report.notEvaluated.find((n) => n.ruleId === "CDN-001")?.reason).toBe("denied");
  });

  it("a denied probe makes the product no_access", async () => {
    const { report, calls } = await audit({ cdn: { zones: [zone("example.com")] }, ssl: { orders: [] } }, { products: ["cdn", "ssl"] }, { PARSPACK_API_TOKEN: TOKEN, PARSPACK_DENY_OPERATIONS: "cdn_*" });
    expect(calls.every((c) => !c.operation?.startsWith("cdn_"))).toBe(true);
    expect(report.coverage.find((c) => c.product === "cdn")?.status).toBe("no_access");
  });
});

describe("7. canaries", () => {
  afterEach(() => vi.restoreAllMocks());

  it("no canary secret and not the token appear in the inventory file, the six reports, stdout or stderr", async () => {
    const dir = mkdtempSync(join(tmpdir(), "audit-canary-"));
    const account = mockAccount(agencyScenario());
    const io = captureIo({ env: { PARSPACK_API_TOKEN: TOKEN, PARSPACK_CONFIG_DIR: dir }, cwd: dir, fetch: account.fetch });
    const stderrWrites: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
      stderrWrites.push(String(chunk));
      return true;
    });
    const args = ["--no-config", "--debug", "--verbose", "--include-inventory", "--inventory-out", "inv.json", "-f", "json", "-o", "out.json"];
    for (const f of FORMATS) args.push("--report", `${f}=report.${f}`);
    const code = await runCli(args, io);
    expect(code).toBe(0);
    expect(account.calls.length).toBeGreaterThan(50);
    expect(stderrWrites.join("")).toMatch(/cdn_index_ssl_certificate GET/);
    const outputs = [io.stdout.text, io.stderr.text, stderrWrites.join(""), ...readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8"))];
    expect(outputs.length).toBe(3 + 8);
    for (const text of outputs) {
      expect(text).not.toMatch(/CANARY_/);
      expect(text).not.toContain(TOKEN);
    }
    // the inventory file is complete enough to prove it was checked
    expect(readFileSync(join(dir, "inv.json"), "utf8")).toContain("mahshid-gallery.ir");
  });
});

describe("8. the sanitizer", () => {
  it("removes every secret field at any depth and keeps public keys and DNS content", () => {
    for (const key of GLOBAL_SECRET_KEYS) {
      const payload = { a: { b: [{ [key]: "SECRET", keep: 1 }] }, [key.toUpperCase()]: "SECRET" };
      expect(JSON.stringify(sanitize("cdn_index_hsts", payload)), key).not.toContain("SECRET");
    }
    for (const [op, keys] of Object.entries(OPERATION_SECRET_KEYS)) {
      for (const key of keys) expect(JSON.stringify(sanitize(op, [{ x: { [key]: "SECRET" } }]))).not.toContain("SECRET");
      // operation-specific keys are not removed elsewhere
      expect(sanitize("cdn_index_hsts", { key: "value" })).toEqual({ key: "value" });
    }
    const kept = { public_key: "ssh-ed25519 AAAA", records: [{ content: "v=spf1 -all" }], name: "x" };
    expect(sanitize("server_list_all_ssh_keys", kept)).toEqual(kept);
  });
});
