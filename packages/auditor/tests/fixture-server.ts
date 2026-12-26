/**
 * A local HTTP server that answers like the Parspack API for one scenario
 * (reusing the engine's mock handler), and a helper that runs the built
 * binary against it. Only 127.0.0.1; no real API, no real token.
 */
import { execFile } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { handleRequest, toCall, type RecordedCall, type Scenario } from "../../audit-engine/tests/helpers/account.js";

export const BIN = resolve(dirname(fileURLToPath(import.meta.url)), "../dist/index.js");
export const DUMMY_TOKEN = "tok_E2E_d41d8cd98f00b204e980";

export interface FixtureServer {
  url: string;
  calls: RecordedCall[];
  close: () => Promise<void>;
}

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((ok) => {
    let data = "";
    req.on("data", (c: Buffer) => (data += c.toString("utf8")));
    req.on("end", () => ok(data));
  });

export async function startFixtureServer(scenario: Scenario): Promise<FixtureServer> {
  const calls: RecordedCall[] = [];
  const server: Server = createServer(async (req, res) => {
    const body = await readBody(req);
    const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v ?? "")]));
    const call = toCall(req.method ?? "GET", `http://127.0.0.1${req.url ?? "/"}`, headers, body === "" ? undefined : body);
    calls.push(call);
    const reply = handleRequest(scenario, call);
    res.writeHead(reply.status, { "content-type": "application/json", ...(reply.headers ?? {}) });
    res.end(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    close: () => new Promise((ok) => server.close(() => ok())),
  };
}

/** An environment without any inherited PARSPACK_* value (so a developer's real token can never be used). */
export function cleanEnv(extra: Record<string, string> = {}): Record<string, string> {
  const home = mkdtempSync(join(tmpdir(), "audit-e2e-home-"));
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined || k.startsWith("PARSPACK_") || k === "NO_COLOR" || k === "FORCE_COLOR") continue;
    env[k] = v;
  }
  return { ...env, HOME: home, USERPROFILE: home, APPDATA: home, PARSPACK_CONFIG_DIR: join(home, "parspack"), ...extra };
}

export function serverEnv(url: string, extra: Record<string, string> = {}): Record<string, string> {
  return cleanEnv({
    PARSPACK_API_TOKEN: DUMMY_TOKEN,
    PARSPACK_BASE_URL_SERVER: `${url}/server`,
    PARSPACK_BASE_URL_CDN: `${url}/cdn`,
    PARSPACK_BASE_URL_SSL: `${url}/ssl`,
    PARSPACK_BASE_URL_DOMAIN: `${url}/domain`,
    PARSPACK_MAX_RETRIES: "0",
    ...extra,
  });
}

export interface BinResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function runBin(args: string[], env: Record<string, string>, cwd?: string): Promise<BinResult> {
  return new Promise((ok) => {
    execFile(process.execPath, [BIN, ...args], { env, cwd: cwd ?? env.HOME, maxBuffer: 64 * 1024 * 1024, timeout: 60_000 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
      ok({ code, stdout, stderr });
    });
  });
}
