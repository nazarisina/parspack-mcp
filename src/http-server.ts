/**
 * Optional Streamable HTTP transport (stateless, JSON responses).
 *
 * Security model:
 * - Binds to 127.0.0.1 by default. Listening on any other address requires
 *   PARSPACK_HTTP_AUTH_TOKEN, because anyone who can reach the port can use
 *   the Parspack token configured on this server.
 * - With PARSPACK_HTTP_AUTH_TOKEN set, every request to /mcp must send
 *   `Authorization: Bearer <token>` (constant-time comparison).
 * - DNS-rebinding protection: on a loopback address, the Host header must be
 *   a loopback name and a browser Origin, when present, must be loopback too.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer as createNodeServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ConfigError, type Config } from "./config.js";
import { debug } from "./log.js";

export const MCP_PATH = "/mcp";
const MAX_BODY_BYTES = 4 * 1024 * 1024;

export interface HttpServerHandle {
  url: string;
  host: string;
  port: number;
  close(): Promise<void>;
}

export function isLoopbackHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  return h === "localhost" || h === "::1" || h === "0:0:0:0:0:0:0:1" || /^127\.\d+\.\d+\.\d+$/.test(h);
}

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
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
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

export async function startHttpServer(config: Config, makeServer: () => Server): Promise<HttpServerHandle> {
  const loopback = isLoopbackHost(config.httpHost);
  if (!loopback && !config.httpAuthToken) {
    throw new ConfigError(
      `Refusing to listen on ${config.httpHost} without PARSPACK_HTTP_AUTH_TOKEN: anyone who can reach the port could use your Parspack token. ` +
        "Set PARSPACK_HTTP_AUTH_TOKEN (16+ characters) or bind to 127.0.0.1.",
    );
  }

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
      if (host && !isLoopbackHost(hostname(host))) {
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
        if (!isLoopbackHost(originHost)) {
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

    let body: unknown;
    try {
      body = JSON.parse(await readBody(req));
    } catch (error) {
      const tooLarge = error instanceof Error && error.message === "body too large";
      sendJson(res, tooLarge ? 413 : 400, rpcError(-32700, tooLarge ? "Request body too large." : "Parse error: invalid JSON."));
      return;
    }

    const server = makeServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  };

  const httpServer = createNodeServer((req, res) => {
    handler(req, res).catch((error: unknown) => {
      debug(config, `HTTP handler error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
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
