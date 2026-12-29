/**
 * Optional Streamable HTTP transport (stateless, JSON responses).
 *
 * Security model:
 * - Binds to 127.0.0.1 by default. Listening on any other address requires
 *   PARSPACK_HTTP_AUTH_TOKEN, because anyone who can reach the port can use
 *   the Parspack token configured on this server (multi-tenant mode may use
 *   PARSPACK_HTTP_ALLOW_OPEN=true instead: there is no server-side token).
 * - With PARSPACK_HTTP_AUTH_TOKEN set, every request to /mcp must send
 *   `Authorization: Bearer <token>` (constant-time comparison).
 * - DNS-rebinding protection: on a loopback address, the Host header must be
 *   a loopback name and a browser Origin, when present, must be loopback too.
 * - Multi-tenant mode: every request carries its tenant's tokens in headers
 *   and gets its own Config and MCP server; nothing tenant-specific outlives
 *   the request except confirmation entries (keyed by a credential
 *   fingerprint, holding no token).
 * - Every response is `Cache-Control: no-store`.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer as createNodeServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  bucketKey,
  ConfigError,
  credentialsFromEnv,
  debug,
  isLoopback,
  parseTenantHeaders,
  RateLimiter,
  TenantHeaderError,
  tenantKey,
  withTenant,
  type Config,
} from "@parspack/core";

export const MCP_PATH = "/mcp";
const MAX_BODY_BYTES = 4 * 1024 * 1024;

export interface HttpServerHandle {
  url: string;
  host: string;
  port: number;
  close(): Promise<void>;
}

/** What the per-request server factory receives. */
export interface RequestContext {
  /** The config for this request: the tenant's in multi-tenant mode, the process config otherwise. */
  config: Config;
  /** Owner of confirmation tokens (HMAC of the credentials). */
  tenantKey: string;
  /** Rate-limit key: the tenant key (plus X-Parspack-User), or the client IP when no token is sent. */
  bucket: string;
}

export interface HttpServerOptions {
  /** Process-level limiter (shared with the toolsets); created when absent. */
  limiter?: RateLimiter;
  /** Key for tenant keys (the confirmation store's secret). Random when absent. */
  secret?: Buffer;
}

export const isLoopbackHost = isLoopback;

/** Hostname part of a Host header ("[::1]:3000" -> "::1", "localhost:3000" -> "localhost"). */
function hostname(hostHeader: string): string {
  const v6 = /^\[([^\]]+)\](?::\d+)?$/.exec(hostHeader);
  if (v6) return v6[1]!;
  return hostHeader.replace(/:\d+$/, "");
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function tokenMatches(header: string | undefined, expected: string): boolean {
  const match = /^Bearer\s+(.+)$/i.exec(header?.trim() ?? "");
  if (!match) return false;
  return timingSafeEqual(digest(match[1]!.trim()), digest(expected));
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

const rpcError = (code: number, message: string) => ({ jsonrpc: "2.0", error: { code, message }, id: null });

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error("body too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Client address: the socket's, or (PARSPACK_TRUST_PROXY=true) X-Real-IP / the last X-Forwarded-For hop. */
export function clientIp(req: Pick<IncomingMessage, "headers" | "socket">, trustProxy: boolean): string {
  if (trustProxy) {
    const real = req.headers["x-real-ip"];
    const realIp = (Array.isArray(real) ? real[0] : real)?.trim();
    if (realIp) return realIp;
    const forwarded = req.headers["x-forwarded-for"];
    const hops = (Array.isArray(forwarded) ? forwarded.join(",") : (forwarded ?? "")).split(",").map((h) => h.trim()).filter(Boolean);
    if (hops.length > 0) return hops[hops.length - 1]!;
  }
  return req.socket.remoteAddress ?? "unknown";
}

export async function startHttpServer(
  config: Config,
  makeServer: (ctx: RequestContext) => Server,
  options: HttpServerOptions = {},
): Promise<HttpServerHandle> {
  const loopback = isLoopback(config.httpHost);
  const openAllowed = config.multiTenant === true && config.httpAllowOpen === true;
  if (!loopback && !config.httpAuthToken && !openAllowed) {
    throw new ConfigError(
      config.multiTenant
        ? `Refusing to listen on ${config.httpHost} in multi-tenant mode without PARSPACK_HTTP_AUTH_TOKEN (gateway deployment) or PARSPACK_HTTP_ALLOW_OPEN=true (open deployment).`
        : `Refusing to listen on ${config.httpHost} without PARSPACK_HTTP_AUTH_TOKEN: anyone who can reach the port could use your Parspack token. ` +
            "Set PARSPACK_HTTP_AUTH_TOKEN (16+ characters) or bind to 127.0.0.1.",
    );
  }
  const limiter = options.limiter ?? new RateLimiter();
  const secret = options.secret ?? randomBytes(32);
  // Tokens of the request being handled, so an unexpected error is logged without them.
  const requestSecrets = new WeakMap<IncomingMessage, string[]>();
  // The role of Authorization is fixed by server config: the gateway secret when one is set, else (open multi-tenant) a Parspack token.
  const authorizationIsToken = config.multiTenant === true && !config.httpAuthToken;
  const singleTenantKey = tenantKey(credentialsFromEnv(config.env), secret);

  const handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/healthz" && req.method === "GET") {
      sendJson(res, 200, { status: "ok" });
      return;
    }
    if (url.pathname !== MCP_PATH && url.pathname !== `${MCP_PATH}/`) {
      sendJson(res, 404, { error: `Not found. The MCP endpoint is ${MCP_PATH}.` });
      return;
    }
    if (loopback) {
      const host = req.headers.host;
      if (host && !isLoopback(hostname(host))) {
        sendJson(res, 403, rpcError(-32000, "Forbidden: Host header is not a loopback address (DNS rebinding protection)."));
        return;
      }
      const origin = req.headers.origin;
      if (origin && origin !== "null") {
        let originHost = "";
        try {
          originHost = new URL(origin).hostname;
        } catch {
          // malformed origin: rejected below
        }
        if (!isLoopback(originHost)) {
          sendJson(res, 403, rpcError(-32000, "Forbidden: cross-origin request (DNS rebinding protection)."));
          return;
        }
      }
    }
    if (config.httpAuthToken && !tokenMatches(req.headers.authorization, config.httpAuthToken)) {
      sendJson(res, 401, rpcError(-32001, "Unauthorized: send Authorization: Bearer <PARSPACK_HTTP_AUTH_TOKEN>."), {
        "WWW-Authenticate": 'Bearer realm="parspack-mcp"',
      });
      return;
    }
    if (req.method !== "POST") {
      // Stateless server: no standalone SSE stream (GET) and no sessions to delete (DELETE).
      sendJson(res, 405, rpcError(-32000, "Method not allowed: this stateless server only accepts POST."), { Allow: "POST" });
      return;
    }

    // Whole-process cap on in-flight requests.
    const release = limiter.acquire("process", config.maxConcurrent ?? 0);
    if (!release) {
      sendJson(res, 503, rpcError(-32000, "Server busy: too many requests in progress. Retry in a moment."), { "Retry-After": "1" });
      return;
    }
    res.on("close", release);

    let ctx: RequestContext;
    if (config.multiTenant) {
      let tenant;
      try {
        tenant = parseTenantHeaders(req.headers, { authorizationIsToken });
      } catch (error) {
        if (!(error instanceof TenantHeaderError)) throw error;
        sendJson(res, 400, rpcError(-32600, `Bad request: ${error.message}.`));
        return;
      }
      const key = tenantKey(tenant.credentials, secret);
      const anonymous = Object.keys(tenant.credentials).length === 0;
      const bucket = anonymous ? `ip:${clientIp(req, config.trustProxy === true)}` : bucketKey(key, tenant.user);
      if (anonymous) {
        const wait = limiter.consume("anon", bucket, config.rateAnonPerMin ?? 0);
        if (wait > 0) {
          sendJson(res, 429, rpcError(-32000, `Rate limit: too many requests without a token from this address; wait ${wait} s.`), { "Retry-After": String(wait) });
          return;
        }
      }
      requestSecrets.set(req, Object.values(tenant.credentials));
      ctx = { config: withTenant(config, tenant, key), tenantKey: key, bucket };
    } else {
      ctx = { config, tenantKey: singleTenantKey, bucket: singleTenantKey };
    }

    let body: unknown;
    try {
      body = JSON.parse(await readBody(req));
    } catch (error) {
      const tooLarge = error instanceof Error && error.message === "body too large";
      sendJson(res, tooLarge ? 413 : 400, rpcError(-32700, tooLarge ? "Request body too large." : "Parse error: invalid JSON."));
      return;
    }

    const server = makeServer(ctx);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    res.setHeader("Cache-Control", "no-store");
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  };

  const httpServer = createNodeServer((req, res) => {
    handler(req, res).catch((error: unknown) => {
      debug(config, `HTTP handler error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`, requestSecrets.get(req) ?? []);
      if (!res.headersSent) sendJson(res, 500, rpcError(-32603, "Internal server error"));
      else res.end();
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(config.httpPort, config.httpHost, () => {
      httpServer.off("error", reject);
      resolve();
    });
  });
  const address = httpServer.address() as AddressInfo;
  const displayHost = address.family === "IPv6" ? `[${address.address}]` : address.address;
  return {
    url: `http://${displayHost}:${address.port}${MCP_PATH}`,
    host: address.address,
    port: address.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        httpServer.closeAllConnections?.();
        httpServer.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
