/** End-to-end: the built dist/index.js as a child process, with --dry-run only (no network). */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { tempDir } from "./harness.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bin = join(root, "dist", "index.js");
const SECRET = "e2e_secret_token_123456";

function parspack(args: string[], env: Record<string, string> = {}) {
  const res = spawnSync(process.execPath, [bin, ...args], {
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", PARSPACK_CONFIG_DIR: tempDir(), PARSPACK_API_TOKEN: SECRET, ...env },
    input: "",
    timeout: 20_000,
  });
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

describe("built CLI (dist/index.js)", () => {
  it("exists and starts with a shebang", () => {
    expect(existsSync(bin)).toBe(true);
    expect(readFileSync(bin, "utf8").startsWith("#!/usr/bin/env node")).toBe(true);
  });

  it("prints the package version", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    const res = parspack(["--version"]);
    expect(res.code).toBe(0);
    expect(res.stdout.trim()).toBe(pkg.version);
  });

  it("previews a destructive call with --dry-run, without the token", () => {
    const res = parspack(["server", "vm", "delete", "63e1-971a-654f-6bac", "--dry-run", "-o", "json"]);
    expect(res.code).toBe(0);
    const out = JSON.parse(res.stdout);
    expect(out).toMatchObject({ dry_run: true, request: { method: "DELETE" } });
    expect(out.request.url).toBe("https://my.parspack.com/cserver/api/public/v1/vms/63e1-971a-654f-6bac");
    expect(res.stdout + res.stderr).not.toContain(SECRET);
  });

  it("previews a generic call with parameters", () => {
    const res = parspack(["call", "cdn_index_dns_record", "--param", "zone_uuid=123e4567-e89b-12d3-a456-426614174000", "--dry-run", "-o", "json"]);
    expect(res.code).toBe(0);
    expect(JSON.parse(res.stdout).request.url).toContain("/zones/123e4567-e89b-12d3-a456-426614174000/dns-records");
  });

  it("searches offline and exits 2 on usage errors", () => {
    const search = parspack(["search", "dns", "-o", "json"]);
    expect(search.code).toBe(0);
    expect(JSON.parse(search.stdout).length).toBeGreaterThan(0);
    expect(parspack(["server", "vm", "frobnicate"]).code).toBe(2);
  });

  it("refuses destructive calls non-interactively (exit 3)", () => {
    const res = parspack(["cdn", "cache", "purge", "123e4567-e89b-12d3-a456-426614174000"]);
    expect(res.code).toBe(3);
    expect(res.stderr).toContain("--allow-destructive");
  });
});
