/**
 * TASK5 §1: secrets in API responses (CDN certificate private keys, the
 * hosting password, CMS passwords, any PEM private key) are redacted by core
 * before any product sees them; PARSPACK_SHOW_SECRETS opts out.
 */
import { describe, expect, it } from "vitest";
import {
  callApi,
  containsPrivateKey,
  describeResponseBody,
  executeOperation,
  isSecretKey,
  loadConfig,
  operationsByName,
  redactResponse,
  REDACTED,
  secretsFromEnv,
  type Env,
  type FetchLike,
} from "../src/index.js";
import {
  CA_B64,
  CERT_B64,
  CERT_PEM,
  cdnCertificatesBody,
  EC_PRIVATE_KEY_PEM,
  hostDetailBody,
  HOST_PASSWORD,
  HOST_PASSWORD_B64,
  leakedSecrets,
  PRIVATE_KEY_B64,
  PRIVATE_KEY_B64_ESCAPED,
  PRIVATE_KEY_PEM,
  PUBLIC_KEY_PEM,
} from "./secret-fixtures.js";

const TOKEN = "secrets_test_token_0123456789";
const op = (name: string) => operationsByName().get(name)!;
const config = (env: Env = {}) => loadConfig({ PARSPACK_API_TOKEN: TOKEN, PARSPACK_MAX_RETRIES: "0", ...env });
const answer = (body: unknown, status = 200): FetchLike => async () => Response.json(body, { status });

describe("isSecretKey", () => {
  it.each([
    "private_key",
    "privateKey",
    "private-key",
    "ssl_private_key",
    "password",
    "admin_password",
    "db_password",
    "passwd",
    "pass",
    "db_pass",
    "smtp-pass",
    "passphrase",
    "secret",
    "client_secret",
    "webhook_secret",
    "api_key",
    "apiKey",
    "x-api-key",
    "token",
    "access_token",
    "credentials",
    "credential",
  ])("%s is a secret", (key) => expect(isSecretKey(key)).toBe(true));

  it.each([
    "bypass",
    "passive",
    "compass",
    "key",
    "public_key",
    "certificate",
    "ca_bundle",
    "token_type",
    "token_expires_at",
    "secret_name",
    "secret_id",
    "password_set",
    "db_password_set",
    "credentials_status",
    "api_key_count",
    "username",
    "domain",
  ])("%s is not a secret", (key) => expect(isSecretKey(key)).toBe(false));
});

describe("containsPrivateKey", () => {
  it("finds PEM private keys of every kind, raw or base64 (standard, URL-safe, with line breaks)", () => {
    expect(containsPrivateKey(PRIVATE_KEY_PEM)).toBe(true);
    expect(containsPrivateKey(EC_PRIVATE_KEY_PEM)).toBe(true);
    expect(containsPrivateKey("-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY-----")).toBe(true);
    expect(containsPrivateKey("-----BEGIN OPENSSH PRIVATE KEY-----\nb3Bl\n-----END OPENSSH PRIVATE KEY-----")).toBe(true);
    expect(containsPrivateKey("-----BEGIN ENCRYPTED PRIVATE KEY-----\nMIIF\n-----END ENCRYPTED PRIVATE KEY-----")).toBe(true);
    expect(containsPrivateKey(`cert and key:\n${CERT_PEM}${PRIVATE_KEY_PEM}`)).toBe(true);
    expect(containsPrivateKey(PRIVATE_KEY_B64)).toBe(true);
    expect(containsPrivateKey(PRIVATE_KEY_B64_ESCAPED)).toBe(true);
    expect(containsPrivateKey(Buffer.from(PRIVATE_KEY_PEM).toString("base64url"))).toBe(true);
    expect(containsPrivateKey(PRIVATE_KEY_B64.replace(/(.{64})/g, "$1\n"))).toBe(true);
  });

  it("keeps certificates, public keys and ordinary strings", () => {
    for (const text of [CERT_PEM, CERT_B64, CA_B64, PUBLIC_KEY_PEM, Buffer.from(PUBLIC_KEY_PEM).toString("base64"), HOST_PASSWORD_B64, "example.com", "", "A".repeat(200), "not base64 at all: ===", "QUJD"]) {
      expect(containsPrivateKey(text), text.slice(0, 30)).toBe(false);
    }
  });
});

describe("redactResponse", () => {
  it("redacts the private keys of a real-shaped cdn_index_ssl_certificate body and keeps the certificates", () => {
    const out = redactResponse(cdnCertificatesBody()) as any;
    const [le, custom] = out.data;
    expect(le.ssl.letsencrypt.credentials).toEqual({ certificate: CERT_B64, private_key: REDACTED, ca_bundle: CA_B64 });
    expect(custom.ssl.custom.credentials).toEqual({ certificate: CERT_B64, key: REDACTED });
    // Everything else is untouched.
    expect(le.ssl.letsencrypt.expiration_time).toBe("2027-03-27 10:20:30");
    expect(le.ssl.letsencrypt.active).toBe(true);
    expect(custom.ssl.custom.domains).toEqual(["shop.example.com", "*.shop.example.com"]);
    expect(out.meta).toEqual({ current_page: 1, last_page: 1, per_page: 10, total: 2 });
    expect(leakedSecrets(JSON.stringify(out))).toEqual([]);
  });

  it("redacts the hosting password and secrets in nested arrays, keeping keys and harmless values", () => {
    const out = redactResponse(hostDetailBody()) as any;
    expect(out.data.password).toBe(REDACTED);
    expect(out.data.username).toBe("exampleuser");
    expect(out.data.ssh).toBe("off");
    const cert = out.data.sites[0].certificates[0];
    expect(cert).toEqual({ certificate: CERT_PEM, key: REDACTED, public_key: PUBLIC_KEY_PEM });
    expect(out.data.cms[0]).toEqual({ name: "wordpress", admin_password: REDACTED, db_password: REDACTED, db_password_set: true });
    expect(leakedSecrets(JSON.stringify(out))).toEqual([]);
    expect(JSON.stringify(out)).not.toContain(HOST_PASSWORD);
  });

  it("handles every JSON shape: top-level arrays and strings, arrays of secrets, numbers, empty values", () => {
    expect(redactResponse([{ token: "abc" }, [PRIVATE_KEY_PEM], "plain"])).toEqual([{ token: REDACTED }, [REDACTED], "plain"]);
    expect(redactResponse(PRIVATE_KEY_B64)).toBe(REDACTED);
    expect(redactResponse("plain text")).toBe("plain text");
    expect(redactResponse({ tokens: ["a1", "b2"], pin: 1234, password: 123456, secret: null, api_key: "", private_key: false })).toEqual({
      tokens: [REDACTED, REDACTED],
      pin: 1234,
      password: REDACTED,
      secret: null,
      api_key: "",
      private_key: false,
    });
    for (const scalar of [null, 0, 1.5, true, undefined]) expect(redactResponse(scalar)).toBe(scalar);
  });

  it("walks objects under a secret key instead of replacing them (credentials.certificate stays)", () => {
    expect(redactResponse({ credentials: { certificate: CERT_B64, private_key: PRIVATE_KEY_B64, password: "x1" } })).toEqual({
      credentials: { certificate: CERT_B64, private_key: REDACTED, password: REDACTED },
    });
  });

  it("keeps a __proto__ key as a plain key and does not touch Object.prototype", () => {
    const parsed = JSON.parse('{"__proto__": {"password": "pw-1234"}, "a": 1}');
    const out = redactResponse(parsed) as Record<string, unknown>;
    expect(Object.keys(out)).toEqual(["__proto__", "a"]);
    expect(JSON.stringify(out)).toBe('{"__proto__":{"password":"[REDACTED]"},"a":1}');
    expect(({} as Record<string, unknown>).password).toBeUndefined();
  });

  it("does not modify its input", () => {
    const body = cdnCertificatesBody();
    const copy = JSON.parse(JSON.stringify(body));
    redactResponse(body);
    expect(body).toEqual(copy);
  });
});

describe("describeResponseBody", () => {
  it("redacts parsed JSON and plain-text bodies unless showSecrets", () => {
    expect(describeResponseBody(JSON.stringify({ password: "pw-123" }), [])).toEqual({ password: REDACTED });
    expect(describeResponseBody(JSON.stringify({ password: "pw-123" }), [], true)).toEqual({ password: "pw-123" });
    expect(describeResponseBody(PRIVATE_KEY_PEM, [])).toBe(REDACTED);
    expect(describeResponseBody(PRIVATE_KEY_PEM, [], true)).toBe(PRIVATE_KEY_PEM);
    expect(describeResponseBody("  ", [])).toBeNull();
  });
});

describe("callApi / executeOperation redact responses (default) and PARSPACK_SHOW_SECRETS opts out", () => {
  const cdn = op("cdn_index_ssl_certificate");
  const host = op("hosting_host_detail");
  const zone = { zone_uuid: "11111111-2222-3333-4444-555555555555" };

  it("cdn_index_ssl_certificate: data and MCP tool result are redacted", async () => {
    const res = await callApi(cdn, zone, config(), { fetch: answer(cdnCertificatesBody()) });
    expect(res.ok).toBe(true);
    expect((res.data as any).data[0].ssl.letsencrypt.credentials.private_key).toBe(REDACTED);
    expect((res.data as any).data[0].ssl.letsencrypt.credentials.certificate).toBe(CERT_B64);
    const tool = await executeOperation(cdn, zone, config(), answer(cdnCertificatesBody()));
    expect(tool.isError).toBeUndefined();
    expect(leakedSecrets(tool.content[0]!.text)).toEqual([]);
    expect(tool.content[0]!.text).toContain(CERT_B64);
  });

  it("hosting_host_detail: the password is redacted", async () => {
    const res = await callApi(host, { host_id: "h1abc" }, config(), { fetch: answer(hostDetailBody()) });
    expect((res.data as any).data.password).toBe(REDACTED);
    expect(leakedSecrets(JSON.stringify(res.data))).toEqual([]);
  });

  it("error responses are redacted too (data and message)", async () => {
    const res = await callApi(host, { host_id: "h1abc" }, config(), { fetch: answer({ message: "Server Error", debug: { password: HOST_PASSWORD, key: PRIVATE_KEY_PEM } }, 500) });
    expect(res.ok).toBe(false);
    expect(leakedSecrets(JSON.stringify(res.data))).toEqual([]);
    expect(leakedSecrets(res.error!)).toEqual([]);
    expect(res.error).toContain("[REDACTED]");
  });

  it("PARSPACK_SHOW_SECRETS=true returns the secrets unchanged", async () => {
    const shown = config({ PARSPACK_SHOW_SECRETS: "true" });
    expect(shown.showSecrets).toBe(true);
    const res = await callApi(cdn, zone, shown, { fetch: answer(cdnCertificatesBody()) });
    expect((res.data as any).data[0].ssl.letsencrypt.credentials.private_key).toBe(PRIVATE_KEY_B64);
    const hostRes = await callApi(host, { host_id: "h1abc" }, shown, { fetch: answer(hostDetailBody()) });
    expect((hostRes.data as any).data.password).toBe(HOST_PASSWORD_B64);
  });

  it("a hand-built config without showSecrets redacts", async () => {
    const { showSecrets: _omit, ...rest } = config();
    const res = await callApi(host, { host_id: "h1abc" }, rest, { fetch: answer(hostDetailBody()) });
    expect((res.data as any).data.password).toBe(REDACTED);
  });
});

describe("PARSPACK_SHOW_SECRETS configuration", () => {
  it("defaults to off and validates its value", () => {
    expect(loadConfig({}).showSecrets).toBe(false);
    expect(loadConfig({ PARSPACK_SHOW_SECRETS: "1" }).showSecrets).toBe(true);
    expect(loadConfig({ PARSPACK_SHOW_SECRETS: "false" }).showSecrets).toBe(false);
    expect(() => loadConfig({ PARSPACK_SHOW_SECRETS: "maybe" })).toThrow(/PARSPACK_SHOW_SECRETS/);
  });

  it("is not itself treated as a secret value (its \"true\" would otherwise be scrubbed from all output)", () => {
    expect(secretsFromEnv({ PARSPACK_SHOW_SECRETS: "true", PARSPACK_API_TOKEN: "tok-12345" })).toEqual(["tok-12345"]);
  });
});
