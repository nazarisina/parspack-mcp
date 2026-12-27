/**
 * TASK5 §1: secrets returned by the API (CDN certificate private keys, the
 * hosting password, CMS passwords) never reach a tool result unless
 * PARSPACK_SHOW_SECRETS=true. Runs the real server over an in-memory transport.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadConfig, type Env, type FetchLike } from "@parspack/core";
import { describe, expect, it } from "vitest";
import { cdnCertificatesBody, CERT_B64, HOST_PASSWORD_B64, hostDetailBody, leakedSecrets, PRIVATE_KEY_B64 } from "../../core/tests/secret-fixtures.js";
import { createServer } from "../src/server.js";
import { CALL_TOOL } from "../src/tools.js";

const ZONE = "11111111-2222-3333-4444-555555555555";

/** The live API shapes: certificates of a zone, a hosting account, an error that echoes a password. */
const api: FetchLike = async (url) => {
  const path = new URL(url).pathname;
  if (path.endsWith("/ssl/certificates")) return Response.json(cdnCertificatesBody());
  if (/\/hosting\/hosts\/[^/]+$/.test(path)) return Response.json(hostDetailBody());
  if (path.includes("/cms/")) return Response.json({ message: "Server Error", data: { db_password: "cms-db-Pw-31337" } }, { status: 500 });
  return Response.json({ data: [] });
};

async function connect(env: Env = {}) {
  const config = loadConfig({ PARSPACK_API_TOKEN: "response_secrets_token_01", PARSPACK_MAX_RETRIES: "0", PARSPACK_TOOL_MODE: "full", ...env });
  const { server } = createServer(config, { fetch: api, sleep: async () => {} });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "response-secrets", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

const text = (result: unknown): string => ((result as { content: { text: string }[] }).content ?? []).map((c) => c.text).join("\n");

describe("MCP tool results redact secrets from API responses", () => {
  it("cdn_index_ssl_certificate: private keys redacted, certificates kept (full mode)", async () => {
    const client = await connect();
    const result = await client.callTool({ name: "cdn_index_ssl_certificate", arguments: { zone_uuid: ZONE } });
    expect(result.isError).toBeFalsy();
    const out = text(result);
    expect(leakedSecrets(out)).toEqual([]);
    const body = JSON.parse(out);
    expect(body.data[0].ssl.letsencrypt.credentials).toMatchObject({ certificate: CERT_B64, private_key: "[REDACTED]" });
    expect(body.data[1].ssl.custom.credentials.key).toBe("[REDACTED]");
  });

  it("hosting_host_detail: the password is redacted, the rest kept", async () => {
    const client = await connect();
    const out = text(await client.callTool({ name: "hosting_host_detail", arguments: { host_id: "h1abc" } }));
    expect(leakedSecrets(out)).toEqual([]);
    expect(JSON.parse(out).data).toMatchObject({ password: "[REDACTED]", username: "exampleuser", domain: "example.com" });
  });

  it("compact mode (parspack_call_operation), curated parspack_list_all and error results", async () => {
    const client = await connect({ PARSPACK_TOOL_MODE: "compact" });
    const viaCall = text(await client.callTool({ name: CALL_TOOL, arguments: { operation: "cdn_index_ssl_certificate", arguments: { zone_uuid: ZONE } } }));
    expect(viaCall).toContain("[REDACTED]");
    expect(leakedSecrets(viaCall)).toEqual([]);
    const listed = text(await client.callTool({ name: "parspack_list_all", arguments: { operation: "cdn_index_ssl_certificate", arguments: { zone_uuid: ZONE } } }));
    expect(listed).toContain("[REDACTED]");
    expect(listed).toContain(CERT_B64);
    expect(leakedSecrets(listed)).toEqual([]);
    const failed = await client.callTool({ name: CALL_TOOL, arguments: { operation: "hosting_list_cms", arguments: { host_id: "h1abc" } } });
    expect(failed.isError).toBe(true);
    expect(leakedSecrets(text(failed))).toEqual([]);
  });

  it("PARSPACK_SHOW_SECRETS=true returns them in clear text", async () => {
    const client = await connect({ PARSPACK_SHOW_SECRETS: "true" });
    const certs = text(await client.callTool({ name: "cdn_index_ssl_certificate", arguments: { zone_uuid: ZONE } }));
    expect(certs).toContain(PRIVATE_KEY_B64);
    const host = text(await client.callTool({ name: "hosting_host_detail", arguments: { host_id: "h1abc" } }));
    expect(host).toContain(HOST_PASSWORD_B64);
  });
});
