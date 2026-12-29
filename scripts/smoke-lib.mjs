/**
 * Shared helpers of the smoke scripts: a local stub of the Parspack APIs, the
 * built parspack-mcp started over HTTP, and raw JSON-RPC calls. No live token
 * and no network access beyond 127.0.0.1.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

export const ENTRY = fileURLToPath(new URL("../packages/mcp/dist/index.js", import.meta.url));
export const PRODUCTS = ["server", "cdn", "ssl", "domain", "hosting", "paas"];

/**
 * A stub API that records every request and answers through `respond`
 * ({ status, body }). Default: echo the Authorization header back, so a
 * missing redaction would show up in the output.
 */
export async function startStub(respond) {
  const seen = [];
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://stub");
      const entry = { method: req.method, path: url.pathname, authorization: req.headers.authorization, body: raw ? JSON.parse(raw) : undefined };
      seen.push(entry);
      const out = respond?.(entry) ?? { status: 200, body: { echo: req.headers.authorization ?? null } };
      res.writeHead(out.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(out.body));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, seen, close: () => new Promise((resolve) => server.close(resolve)) };
}

/** Start the built server with --http on a free port; resolves with its URL and its captured stderr. */
export async function startServer(args, env) {
  const child = spawn(process.execPath, [ENTRY, "--http", "--port", "0", ...args], {
    env: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const io = { stdout: "", stderr: "" };
  child.stdout.on("data", (c) => (io.stdout += c));
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${io.stderr}`)), 20_000);
    child.stderr.on("data", (c) => {
      io.stderr += c;
      const match = /listening on (http:\/\/\S+)/.exec(io.stderr);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited with ${code}:\n${io.stderr}`));
    });
  });
  return { url, io, stop: () => child.kill() };
}

let nextId = 1;

/** One JSON-RPC request to the stateless endpoint; returns the parsed `result` (or throws on a JSON-RPC error). */
export async function rpc(url, method, params, headers = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text}`);
  const message = JSON.parse(text);
  if (message.error) throw new Error(`JSON-RPC error: ${JSON.stringify(message.error)}`);
  return { result: message.result, raw: text };
}

/** tools/call; returns { text, isError, raw }. */
export async function callTool(url, name, args, headers = {}) {
  const { result, raw } = await rpc(url, "tools/call", { name, arguments: args }, headers);
  return { text: result.content.map((c) => c.text).join("\n"), isError: result.isError === true, raw };
}

export function baseUrlEnv(base) {
  return Object.fromEntries(PRODUCTS.map((p) => [`PARSPACK_BASE_URL_${p.toUpperCase()}`, base]));
}

let failures = 0;

export function check(condition, label) {
  if (condition) {
    console.log(`  ok   ${label}`);
  } else {
    failures++;
    console.log(`  FAIL ${label}`);
  }
}

export function finish(name) {
  if (failures > 0) {
    console.error(`${name}: ${failures} check(s) failed`);
    process.exitCode = 1;
    return;
  }
  console.log(`${name}: all checks passed`);
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
