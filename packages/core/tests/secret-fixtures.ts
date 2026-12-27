/**
 * Real-shaped API responses that carry secrets, shared by the core, MCP, CLI
 * and auditor redaction tests. The private keys are real (generated per run);
 * the shapes follow the live API and the spec examples:
 * - cdn_index_ssl_certificate: data[].ssl.<type>.credentials.{certificate, private_key, ca_bundle}, base64 PEM;
 * - hosting_host_detail: data.password, base64.
 */
import { generateKeyPairSync } from "node:crypto";

const b64 = (text: string): string => Buffer.from(text, "utf8").toString("base64");

const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
/** PKCS#8 "-----BEGIN PRIVATE KEY-----". */
export const PRIVATE_KEY_PEM = ec.privateKey.export({ type: "pkcs8", format: "pem" }) as string;
/** SEC1 "-----BEGIN EC PRIVATE KEY-----". */
export const EC_PRIVATE_KEY_PEM = ec.privateKey.export({ type: "sec1", format: "pem" }) as string;
/** A public key is not a secret either, but it is not a certificate: it is kept too. */
export const PUBLIC_KEY_PEM = ec.publicKey.export({ type: "spki", format: "pem" }) as string;

/** Certificate-shaped PEM (the content does not matter to redaction, only the label). */
export const CERT_PEM = [
  "-----BEGIN CERTIFICATE-----",
  "MIIBszCCAVmgAwIBAgIUPublicCertificateBodyNotASecretAAAAAAAAAAAAAwCgYIKoZIzj0EAwIw",
  "ETEPMA0GA1UEAwwGZXhhbXBsZTAeFw0yNjEyMjcwMDAwMDBaFw0yNzAzMjcwMDAwMDBaMBExDzANBgNV",
  "-----END CERTIFICATE-----",
  "",
].join("\n");
export const CA_PEM = CERT_PEM.replace("PublicCertificateBody", "IntermediateCaBundleXX");

export const PRIVATE_KEY_B64 = b64(PRIVATE_KEY_PEM);
/** The live API base64-encodes PEM with literal "\n" sequences, not line breaks (spec example). */
export const PRIVATE_KEY_B64_ESCAPED = b64(PRIVATE_KEY_PEM.replace(/\n/g, "\\n"));
export const CERT_B64 = b64(CERT_PEM);
export const CA_B64 = b64(CA_PEM);

export const HOST_PASSWORD = "Hx7-q9Lw2Zp4";
export const HOST_PASSWORD_B64 = b64(HOST_PASSWORD);
export const CMS_DB_PASSWORD = "cms-db-Pw-31337";

/** Body of cdn_index_ssl_certificate: a Let's Encrypt and a custom certificate. */
export function cdnCertificatesBody(domain = "example.com"): Record<string, unknown> {
  return {
    success: true,
    message: "Successfully retrieved",
    data: [
      {
        domain,
        status: "ok",
        ssl_type: "letsencrypt",
        ssl: {
          letsencrypt: {
            expiration_time: "2027-03-27 10:20:30",
            active: true,
            credentials: { certificate: CERT_B64, private_key: PRIVATE_KEY_B64, ca_bundle: CA_B64 },
          },
          custom: null,
        },
      },
      {
        domain: `shop.${domain}`,
        status: "ok",
        ssl_type: "custom",
        ssl: {
          letsencrypt: null,
          custom: {
            expiration_time: "2027-06-01 00:00:00",
            active: false,
            domains: [`shop.${domain}`, `*.shop.${domain}`],
            // A generic key name: only the content (base64 PEM) gives it away.
            credentials: { certificate: CERT_B64, key: PRIVATE_KEY_B64_ESCAPED },
          },
        },
      },
    ],
    meta: { current_page: 1, last_page: 1, per_page: 10, total: 2 },
  };
}

/** Body of hosting_host_detail (spec example fields) with the base64 password, plus nested arrays holding PEM. */
export function hostDetailBody(id = "h1abc"): Record<string, unknown> {
  return {
    status: "success",
    message: "detail fetched successfully",
    data: {
      id,
      domain: "example.com",
      username: "exampleuser",
      password: HOST_PASSWORD_B64,
      ssh: "off",
      ssl_protection: "on",
      status: "Active",
      billing_cycle: "monthly",
      amount: "21750",
      email_server_smtp: "smtp.example.com",
      default_ns_records: { ns1: "ns1.example.net", ns2: "ns2.example.net" },
      // Nested arrays: a raw PEM private key under an innocent name, next to a public certificate.
      sites: [{ domain: "example.com", certificates: [{ certificate: CERT_PEM, key: EC_PRIVATE_KEY_PEM, public_key: PUBLIC_KEY_PEM }] }],
      cms: [{ name: "wordpress", admin_password: "wp-admin-Pw-1", db_password: CMS_DB_PASSWORD, db_password_set: true }],
    },
  };
}

/** Distinctive pieces of every secret above, in all the encodings they appear in. */
export const SECRET_FRAGMENTS: readonly string[] = [
  PRIVATE_KEY_B64.slice(0, 48),
  PRIVATE_KEY_B64_ESCAPED.slice(0, 48),
  PRIVATE_KEY_PEM.split("\n")[1]!,
  EC_PRIVATE_KEY_PEM.split("\n")[1]!,
  "PRIVATE KEY-----",
  HOST_PASSWORD_B64,
  HOST_PASSWORD,
  CMS_DB_PASSWORD,
  "wp-admin-Pw-1",
];

/** The secret fragments found in a text (empty when nothing leaked). */
export function leakedSecrets(text: string): string[] {
  return SECRET_FRAGMENTS.filter((s) => text.includes(s));
}
