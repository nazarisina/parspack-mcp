/**
 * Concurrency: many tool calls in flight at once (with random latency, so they
 * interleave) must each send exactly the credentials configured for their
 * product. Guards against shared mutable state in the HTTP client, the token
 * resolution and the header construction (the one-off HTTP 401 seen when
 * parspack_account_overview ran in parallel with other calls).
 */
import { loadConfig, loadOperations, type FetchLike } from "@parspack/core";
import { describe, expect, it } from "vitest";
import { createToolset } from "../src/tools.js";

const SHARED = "shared_token_0123456789";
const SERVER = "server_only_token_987654321";
const PAAS_KEY = "paas_api_key_555555555";

interface Seen {
  url: string;
  headers: Record<string, string>;
}

function latencyFetch(): { fetch: FetchLike; seen: Seen[]; maxInFlight: () => number } {
  const seen: Seen[] = [];
  let inFlight = 0;
  let max = 0;
  const fetch: FetchLike = async (url, init) => {
    inFlight++;
    max = Math.max(max, inFlight);
    // Copy before the await: what was handed to fetch must not change afterwards either.
    const snapshot = { ...(init.headers as Record<string, string>) };
    await new Promise((r) => setTimeout(r, Math.random() * 15));
    expect(init.headers).toEqual(snapshot);
    seen.push({ url, headers: snapshot });
    inFlight--;
    const path = new URL(url).pathname;
    if (path.endsWith("/vms")) return Response.json({ vms: [{ id: "aaaa-1111-2222-3333", name: "web" }], meta: { total: 1 } });
    return Response.json({ data: [] });
  };
  return { fetch, seen, maxInFlight: () => max };
}

function expectedAuth(url: string): Record<string, string> {
  if (url.includes("/cserver/")) return { Authorization: `Bearer ${SERVER}` };
  if (url.includes("/api/paas/")) return { "x-api-key": PAAS_KEY };
  return { Authorization: `Bearer ${SHARED}` };
}

describe("concurrent tool calls", () => {
  it("every request carries the credentials of its own product (200 calls in flight)", async () => {
    const config = loadConfig({
      PARSPACK_TOOL_MODE: "full",
      PARSPACK_API_TOKEN: SHARED,
      PARSPACK_SERVER_TOKEN: SERVER,
      PARSPACK_PAAS_API_KEY: PAAS_KEY,
      PARSPACK_MAX_RETRIES: "0",
    });
    const { fetch, seen, maxInFlight } = latencyFetch();
    const toolset = createToolset(loadOperations(), config, { fetch, sleep: async () => {} });
    const names = ["parspack_account_overview", "server_list_all_vms", "cdn_get_service_list", "ssl_list_all_ssl_orders", "domain_list_domains", "hosting_retrieve_client_hosts", "paas_list_applications", "parspack_find_vm"];
    const calls = Array.from({ length: 200 }, (_, i) => {
      const name = names[i % names.length]!;
      return toolset.call(name, name === "parspack_find_vm" ? { query: "web" } : {});
    });
    const results = await Promise.all(calls);
    for (const r of results) expect(r.isError, r.content[0]?.text).toBeFalsy();
    expect(maxInFlight()).toBeGreaterThan(20);
    expect(seen.length).toBeGreaterThan(200);
    for (const s of seen) {
      const want = expectedAuth(s.url);
      for (const [k, v] of Object.entries(want)) expect(s.headers[k], s.url).toBe(v);
      // Never both schemes, never another product's credential.
      if (want["x-api-key"]) expect(s.headers.Authorization).toBeUndefined();
      else expect(s.headers["x-api-key"]).toBeUndefined();
      expect(s.headers.Accept).toBe("application/json");
    }
  });

  it("toolsets with different configs in one process do not affect each other", async () => {
    const a = latencyFetch();
    const b = latencyFetch();
    const one = createToolset(loadOperations(), loadConfig({ PARSPACK_TOOL_MODE: "full", PARSPACK_API_TOKEN: "token_for_a_111111" }), { fetch: a.fetch });
    const two = createToolset(loadOperations(), loadConfig({ PARSPACK_TOOL_MODE: "full", PARSPACK_API_TOKEN: "token_for_b_222222", PARSPACK_LANG: "fa" }), { fetch: b.fetch });
    await Promise.all(Array.from({ length: 60 }, (_, i) => (i % 2 ? one : two).call("parspack_account_overview", {})));
    expect(a.seen.every((s) => s.headers.Authorization === "Bearer token_for_a_111111" || s.headers["x-api-key"] === undefined)).toBe(true);
    expect(a.seen.every((s) => s.headers["Accept-Language"] === "en")).toBe(true);
    expect(b.seen.every((s) => s.headers["Accept-Language"] === "fa")).toBe(true);
    expect(b.seen.filter((s) => s.headers.Authorization).every((s) => s.headers.Authorization === "Bearer token_for_b_222222")).toBe(true);
    expect(a.seen.some((s) => JSON.stringify(s.headers).includes("token_for_b"))).toBe(false);
  });

  it("uses the environment snapshot taken at startup (as index.ts does), even if the source changes mid-flight", async () => {
    const env = { PARSPACK_TOOL_MODE: "full", PARSPACK_API_TOKEN: "startup_token_3333333" };
    const { fetch, seen } = latencyFetch();
    const toolset = createToolset(loadOperations(), loadConfig({ ...env }), { fetch });
    const pending = toolset.call("server_list_all_vms", {});
    env.PARSPACK_API_TOKEN = "changed_token_4444444";
    await pending;
    await toolset.call("server_list_all_vms", {});
    expect(seen.map((s) => s.headers.Authorization)).toEqual(["Bearer startup_token_3333333", "Bearer startup_token_3333333"]);
  });
});
