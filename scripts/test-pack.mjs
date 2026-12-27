#!/usr/bin/env node
/**
 * Packaging smoke test (npm run test:pack; run `npm run build` first).
 *
 * 1. `npm pack` parspack-mcp, parspack-cli and parspack-auditor into a temp
 *    directory.
 * 2. Check each tarball: no dependency on the private @parspack/* core, no
 *    TypeScript sources or tests, an executable entry point with a shebang.
 * 3. Install the tarballs into a clean temp project.
 * 4. Run the installed binaries: parspack-mcp --version and tools/list +
 *    tools/call over stdio; parspack --version, search, call --dry-run (the
 *    dummy token must not appear) and completion; parspack-audit --version,
 *    --demo (JSON report with every rule; exit 10 with --fail-on critical)
 *    and --plan (GET operations only), offline and without a token.
 *
 * With `--tarballs <dir>` steps 1 and 2 are skipped and the parspack-mcp-*.tgz,
 * parspack-cli-*.tgz and parspack-auditor-*.tgz already in <dir> are installed
 * instead. That needs no
 * build and no dev dependencies, so CI uses it to run packages built on a
 * current Node.js under the oldest supported ones (Node 18 / 20).
 *
 * Never uses real credentials: every PARSPACK_* variable from the parent
 * environment is dropped and a dummy token is set where one is needed.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = [
  { name: "parspack-mcp", dir: "packages/mcp", bin: "parspack-mcp" },
  { name: "parspack-cli", dir: "packages/cli", bin: "parspack" },
  { name: "parspack-auditor", dir: "packages/auditor", bin: "parspack-audit" },
];
const DUMMY_TOKEN = "pack_smoke_dummy_token_not_real";
const isWin = process.platform === "win32";
const keep = process.argv.includes("--keep");
const tarballsAt = process.argv.indexOf("--tarballs");
const tarballsDir = tarballsAt >= 0 ? process.argv[tarballsAt + 1] : undefined;
if (tarballsAt >= 0 && (!tarballsDir || tarballsDir.startsWith("--"))) {
  console.error("--tarballs needs the directory that contains the packed .tgz files");
  process.exit(2);
}

let failures = 0;
const ok = (msg) => console.log(`  ok  ${msg}`);
const fail = (msg) => {
  failures++;
  console.error(`  FAIL ${msg}`);
};
const check = (cond, msg) => (cond ? ok(msg) : fail(msg));

/** A clean environment: no PARSPACK_* settings or credentials from the caller. */
function cleanEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith("PARSPACK_")) env[k] = v;
  return { ...env, NO_COLOR: "1", ...extra };
}

function npm(args, cwd) {
  // Under `npm run`, npm_execpath is npm's CLI script: run it with node (no shell, so paths need no quoting).
  const execPath = process.env.npm_execpath;
  const res = execPath && /\.[cm]?js$/.test(execPath)
    ? spawnSync(process.execPath, [execPath, ...args], { cwd, encoding: "utf8", env: cleanEnv() })
    : spawnSync("npm", args, { cwd, encoding: "utf8", shell: isWin, env: cleanEnv() });
  if (res.status !== 0) throw new Error(`npm ${args.join(" ")} failed (${res.status}):\n${res.stdout}\n${res.stderr}`);
  return res.stdout;
}

/** JSON.parse that returns undefined (so the check that follows fails) instead of throwing. */
function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function node(script, args, options = {}) {
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 60_000, ...options });
}

/** Send JSON-RPC lines to an MCP server over stdio; resolves with the responses by id. */
function mcpSession(script, messages, env, waitForIds) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [script], { env, stdio: ["pipe", "pipe", "pipe"] });
    const responses = new Map();
    let buffer = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`MCP server did not answer ids ${waitForIds.join(", ")} in time. stderr:\n${stderr}`));
    }, 30_000);
    child.stderr.on("data", (d) => (stderr += d));
    child.stdout.on("data", (d) => {
      buffer += d;
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id !== undefined) responses.set(msg.id, msg);
      }
      if (waitForIds.every((id) => responses.has(id))) {
        clearTimeout(timer);
        child.kill();
        resolvePromise({ responses, stderr });
      }
    });
    child.on("error", reject);
    for (const m of messages) child.stdin.write(`${JSON.stringify(m)}\n`);
  });
}

/** Steps 1 and 2: `npm pack` the packages into `packs` and check what the tarballs contain. */
function packAndCheck(packs) {
  for (const p of PACKAGES) {
    if (!existsSync(join(root, p.dir, "dist", "index.js"))) throw new Error(`${p.dir}/dist/index.js is missing: run \`npm run build\` first.`);
  }

  console.log("\n1. npm pack");
  mkdirSync(packs, { recursive: true });
  const packed = JSON.parse(npm(["pack", ...PACKAGES.flatMap((p) => ["-w", p.name]), "--pack-destination", packs, "--json"], root));
  for (const p of PACKAGES) {
    const info = packed.find((x) => x.name === p.name);
    if (!info) throw new Error(`npm pack did not produce ${p.name}`);
    p.tarball = join(packs, info.filename);
    p.files = info.files.map((f) => f.path);
    ok(`${info.filename}: ${info.entryCount} files, ${(info.size / 1024).toFixed(0)} KiB packed`);
  }

  console.log("\n2. Tarball contents");
  for (const p of PACKAGES) {
    const sources = p.files.filter((f) => /^(src|tests|scripts)\//.test(f) || (/\.ts$/.test(f) && !/\.d\.ts$/.test(f)));
    check(sources.length === 0, `${p.name} ships no sources or tests${sources.length ? `: ${sources.slice(0, 5).join(", ")}` : ""}`);
    check(p.files.includes("dist/index.js"), `${p.name} ships dist/index.js`);
    for (const f of ["README.md", "CHANGELOG.md", "LICENSE", "package.json"]) check(p.files.includes(f), `${p.name} ships ${f}`);
    const secretish = p.files.filter((f) => /(^|\/)\.env|\.npmrc$|config\.json$|\.scratch\//.test(f));
    check(secretish.length === 0, `${p.name} ships no env / config / scratch files${secretish.length ? `: ${secretish.join(", ")}` : ""}`);
  }
}

async function main() {
  const work = mkdtempSync(join(tmpdir(), "parspack-pack-"));
  const packs = join(work, "packs");
  const app = join(work, "app");
  console.log(`Working in ${work} (Node ${process.version})`);
  try {
    if (tarballsDir) {
      console.log(`\n1-2. Using the tarballs in ${resolve(tarballsDir)} (npm pack and content checks skipped)`);
      for (const p of PACKAGES) {
        const pattern = new RegExp(`^${p.name}-\\d.*\\.tgz$`);
        const found = readdirSync(tarballsDir).filter((f) => pattern.test(f));
        if (found.length !== 1) throw new Error(`Expected exactly one ${p.name}-<version>.tgz in ${tarballsDir}, found ${found.length}.`);
        p.tarball = resolve(tarballsDir, found[0]);
        ok(found[0]);
      }
    } else {
      packAndCheck(packs);
    }

    console.log("\n3. Install into a clean project");
    mkdirSync(app, { recursive: true });
    writeFileSync(join(app, "package.json"), JSON.stringify({ name: "pack-smoke", version: "0.0.0", private: true }, null, 2));
    npm(["install", "--no-audit", "--no-fund", ...PACKAGES.map((p) => p.tarball)], app);
    for (const p of PACKAGES) {
      const installed = join(app, "node_modules", p.name);
      const pkg = JSON.parse(readFileSync(join(installed, "package.json"), "utf8"));
      const deps = Object.keys(pkg.dependencies ?? {});
      check(!deps.some((d) => d.startsWith("@parspack/")), `${p.name}@${pkg.version} does not depend on a private @parspack/* package (dependencies: ${deps.join(", ") || "none"})`);
      p.version = pkg.version;
      p.script = join(installed, pkg.bin[p.bin]);
      check(readFileSync(p.script, "utf8").startsWith("#!/usr/bin/env node"), `${p.name} bin "${p.bin}" starts with a node shebang`);
      const shim = join(app, "node_modules", ".bin", isWin ? `${p.bin}.cmd` : p.bin);
      check(existsSync(shim), `npm linked the "${p.bin}" command`);
    }
    const [mcp, cli, auditor] = PACKAGES;

    console.log("\n4. Run parspack-mcp");
    const mcpVersion = node(mcp.script, ["--version"], { env: cleanEnv() });
    check(mcpVersion.status === 0 && mcpVersion.stdout.trim().endsWith(mcp.version), `parspack-mcp --version prints ${mcp.version}`);
    const { responses } = await mcpSession(
      mcp.script,
      [
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "pack-smoke", version: "0" } } },
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
        { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "parspack_search_operations", arguments: { query: "dns record" } } },
      ],
      cleanEnv({ PARSPACK_API_TOKEN: DUMMY_TOKEN }),
      [1, 2, 3],
    );
    check(responses.get(1)?.result?.serverInfo?.version === mcp.version, "initialize reports the package version");
    const tools = responses.get(2)?.result?.tools ?? [];
    check(tools.some((t) => t.name === "parspack_search_operations"), `tools/list lists parspack_search_operations (${tools.length} tools)`);
    const searchText = JSON.stringify(responses.get(3)?.result ?? {});
    check(!responses.get(3)?.result?.isError && searchText.includes("cdn_store_dns_record"), "tools/call parspack_search_operations finds cdn_store_dns_record");

    console.log("\n5. Run parspack (CLI)");
    const cliEnv = cleanEnv({ PARSPACK_API_TOKEN: DUMMY_TOKEN, PARSPACK_CONFIG_DIR: join(work, "config") });
    const v = node(cli.script, ["--version"], { env: cliEnv });
    check(v.status === 0 && v.stdout.trim() === cli.version, `parspack --version prints ${cli.version}`);
    const search = node(cli.script, ["search", "dns", "record", "-o", "json"], { env: cliEnv });
    check(search.status === 0 && JSON.parse(search.stdout).some((r) => r.operation === "cdn_store_dns_record"), "parspack search dns record finds cdn_store_dns_record");
    const searchDns = node(cli.script, ["search", "dns"], { env: cliEnv });
    check(searchDns.status === 0 && searchDns.stdout.includes("dns"), "parspack search dns prints matches");
    const dryList = node(cli.script, ["call", "server_list_all_vms", "--dry-run"], { env: cliEnv });
    check(dryList.status === 0 && /dry.run/i.test(dryList.stdout), "parspack call server_list_all_vms --dry-run prints a preview and exits 0");
    check(!`${dryList.stdout}${dryList.stderr}`.includes(DUMMY_TOKEN), "the server_list_all_vms preview does not contain the token");
    const dry = node(cli.script, ["call", "cdn_index_dns_record", "-p", "zone_uuid=123e4567-e89b-12d3-a456-426614174000", "--dry-run", "-o", "json"], { env: cliEnv });
    check(dry.status === 0 && dry.stdout.includes('"dry_run": true'), "parspack call --dry-run prints a preview and exits 0");
    check(!`${dry.stdout}${dry.stderr}`.includes(DUMMY_TOKEN), "the dry-run preview does not contain the token");
    const usage = node(cli.script, ["sever"], { env: cliEnv });
    check(usage.status === 2 && usage.stderr.includes("Did you mean server?"), "an unknown command exits 2 with a suggestion");
    const completion = node(cli.script, ["completion", "bash"], { env: cliEnv });
    check(completion.status === 0 && completion.stdout.includes("_parspack_complete"), "parspack completion bash prints the script");

    console.log("\n6. Run parspack-audit (auditor)");
    // No token and no config file: --demo and --plan must work offline.
    const auditCwd = join(work, "audit");
    mkdirSync(auditCwd, { recursive: true });
    const auditOpts = { env: cleanEnv({ PARSPACK_CONFIG_DIR: join(work, "config") }), cwd: auditCwd };
    const av = node(auditor.script, ["--version"], auditOpts);
    check(av.status === 0 && av.stdout.trim().endsWith(auditor.version), `parspack-audit --version prints ${auditor.version}`);
    const demo = node(auditor.script, ["--demo", "-f", "json"], auditOpts);
    const report = parseJson(demo.stdout);
    check(demo.status === 0 && report?.schemaVersion === "1.0", "parspack-audit --demo -f json prints a schema 1.0 report and exits 0");
    check(report?.tool?.version === auditor.version, "the demo report carries the package version");
    check(
      Array.isArray(report?.rules) && report.rules.length > 0 && report.rules.length === report?.tool?.rules,
      `the demo report lists every rule (${report?.rules?.length ?? 0})`,
    );
    const plan = node(auditor.script, ["--plan", "-f", "json"], auditOpts);
    const planned = parseJson(plan.stdout);
    const ops = Array.isArray(planned) ? planned.flatMap((p) => p.operations ?? []) : [];
    check(plan.status === 0 && ops.length > 0 && ops.every((o) => o.method === "GET"), `parspack-audit --plan lists GET operations only (${ops.length})`);
    const failOn = node(auditor.script, ["--demo", "--fail-on", "critical", "--quiet"], auditOpts);
    check(failOn.status === 10, `parspack-audit --demo --fail-on critical exits 10 (got ${failOn.status})`);
  } finally {
    if (keep) console.log(`\nKept ${work}`);
    else rmSync(work, { recursive: true, force: true });
  }
  if (failures > 0) {
    console.error(`\n${failures} packaging check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll packaging checks passed.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
