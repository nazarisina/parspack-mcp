import { describe, expect, it } from "vitest";
import { buildRequest, executeOperation, RequestError } from "../src/http.js";
import { createToolset } from "../src/tools.js";
import { config, mockFetch, op, operations } from "./helpers.js";

const TOKEN = "tok_secret_123456";
const env = (extra: Record<string, string> = {}): Record<string, string> => ({ PARSPACK_API_TOKEN: TOKEN, ...extra });
const call = async (name: string, args: Record<string, unknown>, extraEnv: Record<string, string> = {}, respond?: Parameters<typeof mockFetch>[0]) => {
  const mock = mockFetch(respond);
  const result = await createToolset(operations, config(env(extraEnv)), mock.fetch).call(name, args);
  return { result, calls: mock.calls, text: result.content[0]!.text };
};

describe("request building (one per product, mocked fetch)", () => {
  it("server: path substitution, JSON body, bearer auth, error handling", async () => {
    const args = { firewall_id: "fw/1 a", name: "web", vm_ids: [1, 2], inbound_rules: [{ protocol: "tcp", ports: "443" }] };
    const { result, calls, text } = await call("server_update_a_firewall", args, {}, () =>
      Response.json({ id: "fw/1 a", name: "web" }),
    );
    expect(calls).toHaveLength(1);
    const sent = calls[0]!;
    expect(sent.method).toBe("PUT");
    expect(sent.url.href).toBe("https://my.parspack.com/cserver/api/public/v1/firewalls/fw%2F1%20a");
    expect(sent.headers).toMatchObject({
      Authorization: `Bearer ${TOKEN}`,
      Accept: "application/json",
      "Accept-Language": "en",
      "Content-Type": "application/json",
    });
    // firewall_id is repeated in the body because the spec documents it there too.
    expect(sent.body).toEqual({ name: "web", vm_ids: [1, 2], inbound_rules: [{ protocol: "tcp", ports: "443" }], firewall_id: "fw/1 a" });
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(text)).toEqual({ id: "fw/1 a", name: "web" });

    const failed = await call("server_update_a_firewall", args, {}, () =>
      Response.json({ message: `Unauthenticated for ${TOKEN}` }, { status: 401, statusText: "Unauthorized" }),
    );
    expect(failed.result.isError).toBe(true);
    expect(failed.text).toContain("HTTP 401");
    expect(failed.text).toContain("Unauthenticated");
    expect(failed.text).not.toContain(TOKEN); // never echo the token, even if the API does
    expect(failed.text).toContain("[REDACTED]");
  });

  it("cdn: query parameters, per-product token, validation error body", async () => {
    const { calls, result } = await call(
      "cdn_index_access_log",
      { zone_uuid: "z-1", page: 2, status_code: 404, uri: "/a b?c=d&e" },
      { PARSPACK_CDN_TOKEN: "cdn_only_token", PARSPACK_LANG: "fa" },
    );
    const sent = calls[0]!;
    expect(sent.method).toBe("GET");
    expect(sent.url.origin + sent.url.pathname).toBe("https://my.parspack.com/cdnapi/external/api/v1/zones/z-1/report/access-log");
    expect(Object.fromEntries(sent.url.searchParams)).toEqual({ page: "2", status_code: "404", uri: "/a b?c=d&e" });
    expect(sent.headers.Authorization).toBe("Bearer cdn_only_token");
    expect(sent.headers["Accept-Language"]).toBe("fa");
    expect(sent.rawBody).toBeUndefined();
    expect(sent.headers["Content-Type"]).toBeUndefined();
    expect(result.isError).toBeUndefined();

    const body = { host: "www", type: "A", ttl: 120, proxy: true, record: [{ ip: "192.0.2.1" }] };
    const failed = await call("cdn_store_dns_record", { zone_uuid: "z-1", ...body }, {}, () =>
      Response.json({ message: "The given data was invalid.", errors: { host: ["taken"] } }, { status: 422 }),
    );
    expect(failed.calls[0]!.method).toBe("POST");
    expect(failed.calls[0]!.url.href).toBe("https://my.parspack.com/cdnapi/external/api/v2/zones/z-1/dns-records");
    expect(failed.calls[0]!.body).toEqual(body);
    expect(failed.calls[0]!.headers.Authorization).toBe(`Bearer ${TOKEN}`); // shared token fallback
    expect(failed.result.isError).toBe(true);
    expect(failed.text).toContain("HTTP 422");
    expect(failed.text).toContain('"host"');
  });

  it("ssl: documented GET body fields are sent as query; POST body; 404", async () => {
    const list = await call("ssl_list_all_ssl_orders", { per_page: 10, domain: "example.com", active_services: 1 });
    const sent = list.calls[0]!;
    expect(sent.method).toBe("GET");
    expect(sent.url.href).toBe("https://my.parspack.com/sslv2/api/public/v1/order/index?per_page=10&domain=example.com&active_services=1");
    expect(sent.rawBody).toBeUndefined();
    expect(sent.headers.Authorization).toBe(`Bearer ${TOKEN}`);

    const reload = await call("ssl_reload_challenge_verification_method", { order_id: 77, method: "dns" }, {}, () =>
      new Response("Not Found", { status: 404 }),
    );
    expect(reload.calls[0]!.method).toBe("POST");
    expect(reload.calls[0]!.url.href).toBe("https://my.parspack.com/sslv2/api/public/v1/order/77/reloadChallenge");
    expect(reload.calls[0]!.body).toEqual({ method: "dns" });
    expect(reload.result.isError).toBe(true);
    expect(reload.text).toContain("HTTP 404");
    expect(reload.text).toContain("Not Found");
  });

  it("domain: root server URL, PUT body, base URL override, missing token", async () => {
    const args = { domainId: "SJHGT334hb432", ns1: "ns1.example.com", ns2: "ns2.example.com" };
    const put = await call("domain_update_name_servers", args, { PARSPACK_DOMAIN_TOKEN: "Bearer dom_token_1" });
    const sent = put.calls[0]!;
    expect(sent.method).toBe("PUT");
    expect(sent.url.href).toBe("https://my.parspack.com/api/chost/v1/domains/domain/SJHGT334hb432/nameservers");
    expect(sent.body).toEqual({ ns1: "ns1.example.com", ns2: "ns2.example.com" });
    expect(sent.headers.Authorization).toBe("Bearer dom_token_1"); // a pasted "Bearer " prefix is tolerated

    const check = await call(
      "domain_domain_availability_check",
      { domain: "example.ir" },
      { PARSPACK_BASE_URL_DOMAIN: "https://staging.example.test/base/" },
    );
    expect(check.calls[0]!.url.href).toBe("https://staging.example.test/base/api/chost/v1/domains/available/domain?domain=example.ir");

    // The token is only needed when a tool is called, and its absence is a tool error.
    const mock = mockFetch();
    const noToken = await createToolset(operations, config({}), mock.fetch).call("domain_list_domains", {});
    expect(noToken.isError).toBe(true);
    expect(noToken.content[0]!.text).toContain("PARSPACK_API_TOKEN");
    expect(noToken.content[0]!.text).toContain("PARSPACK_DOMAIN_TOKEN");
    expect(mock.calls).toHaveLength(0);
  });

  it("hosting: POST body, DELETE with query, required arguments, server error", async () => {
    const created = await call("hosting_create_email_account", { host_id: "abc1234567", username: "info", password: "S3cret!pw", domain: "example.com", quota: 500 });
    const sent = created.calls[0]!;
    expect(sent.method).toBe("POST");
    expect(sent.url.href).toBe("https://my.parspack.com/api/chost/v1/hosting/hosts/abc1234567/email-accounts");
    expect(sent.body).toEqual({ username: "info", password: "S3cret!pw", domain: "example.com", quota: 500 });
    expect(sent.headers.Authorization).toBe(`Bearer ${TOKEN}`);

    const removed = await call(
      "hosting_delete_email_account",
      { host_id: "abc1234567", domain: "example.com", username: "info" },
      { PARSPACK_ALLOW_DESTRUCTIVE: "true" },
      () => new Response(null, { status: 204 }),
    );
    expect(removed.calls[0]!.method).toBe("DELETE");
    expect(removed.calls[0]!.url.href).toBe(
      "https://my.parspack.com/api/chost/v1/hosting/hosts/abc1234567/email-accounts?domain=example.com&username=info",
    );
    expect(removed.calls[0]!.rawBody).toBeUndefined();
    expect(removed.result.isError).toBeUndefined();
    expect(JSON.parse(removed.text)).toEqual({ status: 204, ok: true, body: null });

    const missing = await call("hosting_create_email_account", { username: "info" });
    expect(missing.result.isError).toBe(true);
    expect(missing.text).toContain("host_id");
    expect(missing.calls).toHaveLength(0);

    const broken = await call("hosting_host_detail", { host_id: "abc" }, {}, () =>
      new Response("<html>Bad Gateway</html>", { status: 502, statusText: "Bad Gateway" }),
    );
    expect(broken.result.isError).toBe(true);
    expect(broken.text).toContain("HTTP 502 Bad Gateway");
    expect(broken.text).toContain("<html>Bad Gateway</html>");
  });

  it("paas: namespace header, query, API-key auth, nested body, network failure", async () => {
    const args = { applicationServiceKind: "deployment", deploymentConfig: "bdd-n8n-1a2b", cluster_id: 5, namespace: "test-paas" };
    const pods = await call("paas_list_pods", args);
    const sent = pods.calls[0]!;
    expect(sent.method).toBe("GET");
    expect(sent.url.href).toBe(
      "https://my.parspack.com/api/paas/public/v1/application-services/deployment/bdd-n8n-1a2b/pods?cluster_id=5",
    );
    expect(sent.headers.namespace).toBe("test-paas");
    expect(sent.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(sent.headers["x-api-key"]).toBeUndefined();

    // API key (x-api-key) instead of a bearer token; namespace default from the environment.
    const mock = mockFetch();
    const { namespace: _omit, ...withoutNamespace } = args;
    const keyOnly = config({ PARSPACK_PAAS_API_KEY: "key_abcdef123", PARSPACK_PAAS_NAMESPACE: "from-env" });
    await createToolset(operations, keyOnly, mock.fetch).call("paas_list_pods", withoutNamespace);
    expect(mock.calls[0]!.headers["x-api-key"]).toBe("key_abcdef123");
    expect(mock.calls[0]!.headers.Authorization).toBeUndefined();
    expect(mock.calls[0]!.headers.namespace).toBe("from-env");

    const update = await call("paas_update_application_parameters", {
      application_id: 12,
      parameters: [{ name: "A", value: "1" }],
      readinessProbe: { command: "true", port: 8080 },
    });
    expect(update.calls[0]!.method).toBe("PUT");
    expect(update.calls[0]!.url.href).toBe("https://my.parspack.com/api/paas/public/v1/applications/12/parameters");
    expect(update.calls[0]!.body).toEqual({ parameters: [{ name: "A", value: "1" }], readinessProbe: { command: "true", port: 8080 } });

    // "Send an empty JSON body": POST/PUT always carry a JSON object.
    const backup = await call("paas_create_a_backup", { applicationServiceKind: "deployment", deploymentConfig: "app" });
    expect(backup.calls[0]!.rawBody).toBe("{}");

    const down = await call("paas_show_healthcheck", {}, {}, () => {
      throw new TypeError(`fetch failed for token ${TOKEN}`);
    });
    expect(down.result.isError).toBe(true);
    expect(down.text).toContain("request failed");
    expect(down.text).not.toContain(TOKEN);
  });
});

describe("request details", () => {
  it("times out after PARSPACK_TIMEOUT_MS", async () => {
    const hanging = (_url: string, init: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(init.signal!.reason));
      });
    const cfg = config(env({ PARSPACK_TIMEOUT_MS: "40" }));
    const started = Date.now();
    const result = await executeOperation(op("server_list_all_vms"), {}, cfg, hanging);
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("timed out after 40 ms");
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("rejects path values that would change the URL", () => {
    const cfg = config(env());
    for (const id of ["..", ".", "", " "]) {
      expect(() => buildRequest(op("server_retrieve_an_existing_vm"), { id }, cfg), JSON.stringify(id)).toThrow(RequestError);
    }
    expect(() => buildRequest(op("server_retrieve_an_existing_vm"), { id: { a: 1 } }, cfg)).toThrow(RequestError);
    const traversal = buildRequest(op("server_retrieve_an_existing_vm"), { id: "../../x?y#z" }, cfg);
    expect(traversal.url).toBe("https://my.parspack.com/cserver/api/public/v1/vms/..%2F..%2Fx%3Fy%23z");
    expect(new URL(traversal.url).pathname).toBe("/cserver/api/public/v1/vms/..%2F..%2Fx%3Fy%23z");
  });

  it("encodes arrays, objects and booleans in the query string", () => {
    const request = buildRequest(op("paas_pod_metrics"), {
      applicationServiceKind: "deployment",
      deploymentConfig: "app",
      pod: "app-1",
      period: "1h",
      types: ["cpu", "memory"],
      extra: { a: true },
    }, config(env()));
    const search = new URL(request.url).searchParams;
    expect(search.getAll("types[]")).toEqual(["cpu", "memory"]);
    expect(search.get("extra[a]")).toBe("1"); // unknown arguments pass through
  });

  it("does not follow redirects and reports them as errors", async () => {
    let redirectMode: RequestInit["redirect"];
    const result = await executeOperation(op("server_list_all_vms"), {}, config(env()), async (_url, init) => {
      redirectMode = init.redirect;
      return new Response(null, { status: 302, headers: { location: "https://elsewhere.example/login" } });
    });
    expect(redirectMode).toBe("manual");
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("HTTP 302");
  });

  it("truncates oversized responses", async () => {
    const cfg = config(env({ PARSPACK_MAX_RESPONSE_CHARS: "100" }));
    const result = await executeOperation(op("hosting_list_logs"), { host_id: "h" }, cfg, async () => new Response("x".repeat(5000)));
    expect(result.content[0]!.text.length).toBeLessThan(300);
    expect(result.content[0]!.text).toContain("truncated");
  });
});
