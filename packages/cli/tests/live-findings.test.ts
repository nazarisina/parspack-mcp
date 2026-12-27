/**
 * TASK5: secrets in API responses (every output format), the `cdn ssl show`
 * summary, --show-secrets, the hosting 403 exit code, and Windows config paths.
 */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cdnCertificatesBody,
  CERT_B64,
  HOST_PASSWORD_B64,
  hostDetailBody,
  leakedSecrets,
  PRIVATE_KEY_B64,
} from "../../core/tests/secret-fixtures.js";
import { configDir, configPath, windowsPath } from "../src/profiles.js";
import { run } from "../src/program.js";
import { certificateSummary } from "../src/views.js";
import { fakeApi } from "./fake-api.js";
import { Capture, cli, FakeStdin, TOKEN } from "./harness.js";

const api = () =>
  fakeApi({
    cdn_index_ssl_certificate: () => cdnCertificatesBody(),
    cdn_index_min_tls_version: () => ({ data: { min_tls_version: "1.2" } }),
    cdn_index_hsts: () => ({ data: { enabled: true, max_age: 31536000 } }),
    hosting_host_detail: () => hostDetailBody(),
  });

const FORMATS = ["json", "yaml", "raw", "table"] as const;

describe("secrets from the API are redacted in every output format", () => {
  it.each(FORMATS)("cdn ssl show -o %s", async (format) => {
    const res = await cli(["cdn", "ssl", "show", "example.com", "-o", format], { fetch: api().fetch });
    expect(res.code, res.stderr).toBe(0);
    expect(leakedSecrets(res.stdout)).toEqual([]);
    expect(leakedSecrets(res.stderr)).toEqual([]);
    if (format === "table") return;
    // Full objects: the private keys are replaced, the public certificate is kept.
    expect(res.stdout).toContain("[REDACTED]");
    expect(res.stdout).toContain(CERT_B64);
  });

  it.each(FORMATS)("hosting show -o %s", async (format) => {
    const res = await cli(["hosting", "show", "h1abc", "-o", format], { fetch: api().fetch });
    expect(res.code, res.stderr).toBe(0);
    expect(leakedSecrets(res.stdout)).toEqual([]);
    expect(res.stdout).toContain("[REDACTED]");
    expect(res.stdout).toContain("exampleuser");
  });

  it.each(FORMATS)("call cdn_index_ssl_certificate -o %s, and --query on a secret path", async (format) => {
    const res = await cli(["call", "cdn_index_ssl_certificate", "--param", "zone_uuid=123e4567-e89b-12d3-a456-426614174000", "-o", format], { fetch: api().fetch });
    expect(res.code, res.stderr).toBe(0);
    expect(leakedSecrets(res.stdout)).toEqual([]);
    const queried = await cli(["call", "hosting_host_detail", "--param", "host_id=h1abc", "-o", format, "--query", "data.password"], { fetch: api().fetch });
    expect(queried.stdout.trim()).toMatch(/^"?\[REDACTED\]"?$/);
  });

  it("--show-secrets prints them, with a warning on stderr", async () => {
    const res = await cli(["cdn", "ssl", "show", "example.com", "-o", "json", "--show-secrets"], { fetch: api().fetch });
    expect(res.code, res.stderr).toBe(0);
    expect(res.stdout).toContain(PRIVATE_KEY_B64);
    expect(res.stderr).toMatch(/warning: secret redaction is OFF/);
    const host = await cli(["hosting", "show", "h1abc", "-o", "yaml", "--show-secrets"], { fetch: api().fetch });
    expect(host.stdout).toContain(HOST_PASSWORD_B64);
  });

  it("PARSPACK_SHOW_SECRETS=true does the same; =false and the default redact without a warning", async () => {
    const on = await cli(["hosting", "show", "h1abc", "-o", "json"], { fetch: api().fetch, env: { PARSPACK_SHOW_SECRETS: "true" } });
    expect(on.stdout).toContain(HOST_PASSWORD_B64);
    expect(on.stderr).toMatch(/secret redaction is OFF/);
    for (const env of [{ PARSPACK_SHOW_SECRETS: "false" }, {}]) {
      const off = await cli(["hosting", "show", "h1abc", "-o", "json"], { fetch: api().fetch, env });
      expect(off.stdout).not.toContain(HOST_PASSWORD_B64);
      expect(off.stderr).not.toMatch(/redaction is OFF/);
    }
  });
});

describe("cdn ssl show: a readable summary in table mode", () => {
  it("one row per certificate (domains, type, status, expiry, active), then TLS and HSTS; no certificate blobs", async () => {
    const res = await cli(["cdn", "ssl", "show", "example.com", "-o", "table"], { fetch: api().fetch });
    expect(res.code, res.stderr).toBe(0);
    const out = res.stdout;
    expect(out).toMatch(/^Certificates\n/);
    expect(out).toMatch(/DOMAINS\s+TYPE\s+STATUS\s+EXPIRES\s+ACTIVE/);
    expect(out).toMatch(/example\.com\s+letsencrypt\s+ok\s+2027-03-27 10:20:30\s+yes/);
    expect(out).toMatch(/shop\.example\.com, \*\.shop\.example\.com\s+custom\s+ok\s+2027-06-01 00:00:00\s+no/);
    expect(out).toMatch(/min_tls_version\s+\{"min_tls_version":"1\.2"\}/);
    expect(out).toMatch(/hsts\s+\{"enabled":true,"max_age":31536000\}/);
    expect(out).not.toContain("LS0tLS1CRUdJTi"); // no base64 PEM at all, not even the public certificate
    expect(out).not.toContain("credentials");
  });

  it("empty list and odd shapes", async () => {
    const empty = fakeApi({ cdn_index_ssl_certificate: () => ({ data: [] }) });
    const res = await cli(["cdn", "ssl", "show", "example.com", "-o", "table"], { fetch: empty.fetch });
    expect(res.stdout).toContain("No edge certificates.");
    expect(certificateSummary("weird")).toEqual({ domains: "weird" });
    expect(certificateSummary({ domain: "a.example", status: "pending", ssl: { custom: { enabled: true, expires_at: "2027-01-01" } } })).toEqual({
      domains: "a.example",
      type: "custom",
      status: "pending",
      expires: "2027-01-01",
      active: true,
    });
  });

  it("--query keeps working on the full (redacted) objects", async () => {
    const res = await cli(["cdn", "ssl", "show", "example.com", "-o", "table", "--query", "certificates[0].ssl_type"], { fetch: api().fetch });
    expect(res.stdout.trim()).toBe("letsencrypt");
  });
});

describe("hosting order 403 'at least Quarterly' is an API error, not an authentication error", () => {
  it("exit code 1 with the pricing hint", async () => {
    const res = await cli(
      ["call", "hosting_create_host_order", "--data", JSON.stringify({ data: { products: [{ id: 1, billing_cycle: "monthly", domain: "example.com", config_options: {} }], domains: [] } }), "--yes", "--allow-billing"],
      {
        fetch: fakeApi({
          hosting_get_host_order_price: () => ({ data: { total: 90000 } }),
          hosting_create_host_order: () => Response.json({ status: "error", message: "Billing cycle must be at least Quarterly for orders under 150000" }, { status: 403 }),
        }).fetch,
      },
    );
    expect(res.code, res.stderr).toBe(1);
    expect(res.stderr).toContain("Orders under 150,000 T must use a quarterly or longer billing cycle");
  });
});

describe("Windows paths from Git Bash / MSYS", () => {
  it.each([
    ["/c/Users/me/AppData/Roaming", "C:\\Users\\me\\AppData\\Roaming"],
    ["\\c\\Users\\me", "C:\\Users\\me"],
    ["/d", "D:\\"],
    ["/cygdrive/e/work/cfg", "E:\\work\\cfg"],
    ["/mnt/c/Users/me", "C:\\Users\\me"],
    ["C:\\Users\\me", "C:\\Users\\me"],
    ["\\\\server\\share\\cfg", "\\\\server\\share\\cfg"],
    ["/tmp/parspack", "/tmp/parspack"],
    ["relative\\dir", "relative\\dir"],
  ])("win32: %s -> %s", (input, expected) => {
    expect(windowsPath(input, "win32")).toBe(expected);
  });

  it("other platforms keep the path", () => {
    expect(windowsPath("/c/Users/me", "linux")).toBe("/c/Users/me");
    expect(windowsPath("/c/Users/me", "darwin")).toBe("/c/Users/me");
  });

  it("configDir / configPath convert HOME, APPDATA and PARSPACK_CONFIG_DIR", () => {
    const io = (env: Record<string, string>, homedir = "/c/Users/me") => ({ platform: "win32" as const, env, homedir });
    expect(configDir(io({ PARSPACK_CONFIG_DIR: "/c/Users/me/.parspack" }))).toBe("C:\\Users\\me\\.parspack");
    expect(configDir(io({ APPDATA: "/c/Users/me/AppData/Roaming" }))).toBe(join("C:\\Users\\me\\AppData\\Roaming", "parspack"));
    expect(configPath(io({}))).toBe(join(join("C:\\Users\\me", "AppData", "Roaming"), "parspack", "config.json"));
    expect(configPath(io({}))).not.toMatch(/^[\\/]c[\\/]/);
  });

  it("whoami prints a normal Windows config_file when HOME is an MSYS path (regression)", async () => {
    const stdout = new Capture();
    const stderr = new Capture();
    const code = await run(["whoami", "--offline", "-o", "json"], {
      stdout,
      stderr,
      stdin: new FakeStdin(false, [], ""),
      env: { PARSPACK_API_TOKEN: TOKEN },
      platform: "win32",
      homedir: "/c/Users/me",
    });
    expect(code, stderr.text).toBe(0);
    const file = JSON.parse(stdout.text).config_file as string;
    expect(file.startsWith("C:\\Users\\me")).toBe(true);
    expect(file).not.toMatch(/^[\\/]c[\\/]/);
  });
});
