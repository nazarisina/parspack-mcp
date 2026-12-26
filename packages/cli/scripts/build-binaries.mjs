#!/usr/bin/env node
/**
 * Standalone executables with `bun build --compile`, from the bundled dist/index.js.
 *
 *   node scripts/build-binaries.mjs                     # all targets
 *   node scripts/build-binaries.mjs --target windows-x64 [--target linux-x64 …]
 *
 * Output: binaries/parspack-<os>-<arch>[.exe] and binaries/SHA256SUMS.
 *
 * Bun version: pinned (BUN_VERSION below; override with --bun <version> or
 * PARSPACK_BUN_VERSION). The binary embeds the whole Bun runtime, which is
 * >99% of its size (the CLI bundle is under 1 MB), and the runtime grew a lot
 * in later releases. windows-x64 with the same bundle:
 *   bun 1.4.2: 83 MB   1.4.3: 93 MB   1.4.5: 111 MB   1.5.0: 156 MB
 * Uses `bun` from PATH when it is the pinned version, else `npx --yes bun@<version>`.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const entry = join(root, "dist", "index.js");
const outDir = join(root, "binaries");
const TARGETS = ["linux-x64", "linux-arm64", "darwin-x64", "darwin-arm64", "windows-x64"];

const args = process.argv.slice(2);
const wanted = args.flatMap((a, i) => (a === "--target" && args[i + 1] ? [args[i + 1]] : a.startsWith("--target=") ? [a.slice(9)] : []));
for (const t of wanted) {
  if (!TARGETS.includes(t)) {
    console.error(`Unknown target "${t}". Targets: ${TARGETS.join(", ")}`);
    process.exit(2);
  }
}
const targets = wanted.length > 0 ? wanted : TARGETS;

if (!existsSync(entry)) {
  console.error("dist/index.js is missing; run `npm run build -w parspack-cli` first.");
  process.exit(1);
}

/** Keep in sync with `bun-version` in .github/workflows (ci.yml, publish.yml). */
const BUN_VERSION = "1.4.2";
const bunFlag = args.findIndex((a) => a === "--bun");
const bunVersion = (bunFlag >= 0 ? args[bunFlag + 1] : undefined) ?? process.env.PARSPACK_BUN_VERSION ?? BUN_VERSION;
if (!/^\d+\.\d+\.\d+$/.test(bunVersion)) {
  console.error(`Invalid Bun version "${bunVersion}" (expected x.y.z).`);
  process.exit(2);
}

const isWin = process.platform === "win32";
function findBun() {
  const probe = spawnSync(isWin ? "bun.exe" : "bun", ["--version"], { encoding: "utf8" });
  if (probe.status === 0 && probe.stdout.trim() === bunVersion) return { cmd: isWin ? "bun.exe" : "bun", pre: [], version: bunVersion };
  if (probe.status === 0) console.log(`bun ${probe.stdout.trim()} on PATH is not the pinned ${bunVersion}; using npx bun@${bunVersion}`);
  const spec = `bun@${bunVersion}`;
  const npx = isWin ? spawnSync(`npx --yes ${spec} --version`, { encoding: "utf8", shell: true }) : spawnSync("npx", ["--yes", spec, "--version"], { encoding: "utf8" });
  if (npx.status === 0) return { cmd: "npx", pre: ["--yes", spec], version: npx.stdout.trim() };
  console.error(`Bun ${bunVersion} is not available: install it (https://bun.sh) or make \`npx --yes ${spec}\` work.`);
  process.exit(1);
}
const bun = findBun();
console.log(`bun ${bun.version}`);

/** Run bun; on Windows `npx` is a .cmd script that needs a shell, so pass one quoted command line. */
function runBun(bunArgs) {
  const all = [...bun.pre, ...bunArgs];
  if (isWin && bun.cmd === "npx") {
    const line = ["npx", ...all.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a))].join(" ");
    return spawnSync(line, { cwd: root, stdio: "inherit", shell: true });
  }
  return spawnSync(bun.cmd, all, { cwd: root, stdio: "inherit" });
}

mkdirSync(outDir, { recursive: true });
for (const target of targets) {
  const file = `parspack-${target}${target.startsWith("windows") ? ".exe" : ""}`;
  const out = join(outDir, file);
  rmSync(out, { force: true });
  const res = runBun(["build", entry, "--compile", "--minify", `--target=bun-${target}`, "--outfile", out]);
  if (res.status !== 0) {
    console.error(`bun build failed for ${target}`);
    process.exit(res.status ?? 1);
  }
  console.log(`${file}: ${(statSync(out).size / 1024 / 1024).toFixed(1)} MB`);
}

// SHA256SUMS over every binary present (so per-target CI jobs can be merged).
const sums = readdirSync(outDir)
  .filter((f) => f.startsWith("parspack-"))
  .sort()
  .map((f) => `${createHash("sha256").update(readFileSync(join(outDir, f))).digest("hex")}  ${f}`);
writeFileSync(join(outDir, "SHA256SUMS"), `${sums.join("\n")}\n`);
console.log(`SHA256SUMS: ${sums.length} file(s)`);

// --smoke: run the binary built for this machine (no network: offline commands and --dry-run only).
if (args.includes("--smoke")) {
  const host = `${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
  const bin = join(outDir, `parspack-${host}${process.platform === "win32" ? ".exe" : ""}`);
  if (!targets.includes(host) || !existsSync(bin)) {
    console.error(`--smoke: no binary for this machine (${host}) was built.`);
    process.exit(1);
  }
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const env = { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", PARSPACK_CONFIG_DIR: join(outDir, ".smoke-config"), PARSPACK_API_TOKEN: "smoke_test_token_0000" };
  const checks = [
    { args: ["--version"], ok: (out) => out.trim() === pkg.version },
    { args: ["search", "dns", "-o", "json"], ok: (out) => JSON.parse(out).some((r) => r.operation === "cdn_store_dns_record") },
    { args: ["search", "dns", "-o", "json", "--query", "operation"], ok: (out) => JSON.parse(out).includes("cdn_store_dns_record") },
    { args: ["search", "dns", "-o", "yaml"], ok: (out) => out.includes("operation: cdn_store_dns_record") },
    {
      args: ["call", "cdn_index_dns_record", "-p", "zone_uuid=123e4567-e89b-12d3-a456-426614174000", "--dry-run", "-o", "json"],
      ok: (out) => JSON.parse(out).request.url.endsWith("/zones/123e4567-e89b-12d3-a456-426614174000/dns-records") && !out.includes("smoke_test_token_0000"),
    },
    { args: ["server", "vm", "delete", "63e1-971a-654f-6bac", "--dry-run", "-o", "json"], ok: (out) => JSON.parse(out).request.method === "DELETE" },
  ];
  let failed = 0;
  for (const c of checks) {
    const res = spawnSync(bin, c.args, { encoding: "utf8", env, input: "" });
    let ok = false;
    try {
      ok = res.status === 0 && c.ok(res.stdout);
    } catch {
      ok = false;
    }
    console.log(`${ok ? "ok  " : "FAIL"} parspack ${c.args.join(" ")} (exit ${res.status})`);
    if (!ok) {
      failed++;
      process.stderr.write(res.stdout + res.stderr);
    }
  }
  rmSync(join(outDir, ".smoke-config"), { recursive: true, force: true });
  if (failed > 0) process.exit(1);
}
