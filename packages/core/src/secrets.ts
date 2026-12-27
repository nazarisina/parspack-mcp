/**
 * Response redaction: Parspack API responses can carry secrets (a CDN
 * certificate's private key, a hosting account password, CMS database
 * passwords, a CI webhook secret, ...). Every product (MCP tool results, CLI
 * output in every format, auditor evidence) gets API data through callApi,
 * which runs it through redactResponse unless PARSPACK_SHOW_SECRETS is on.
 *
 * Detection:
 * - by key name (RESPONSE_SECRET_FIELD): the value is replaced, the key kept;
 *   objects and arrays under such a key are walked, not replaced, so a public
 *   certificate next to a private key survives;
 * - by content, in any string: a PEM private key block, or base64 that
 *   decodes to one. Public certificates (BEGIN CERTIFICATE) are kept.
 */

export const REDACTED = "[REDACTED]";

/**
 * Response property names whose scalar values are secrets: private keys,
 * passwords / passphrases, secrets, tokens, API keys and credentials.
 * "pass" only as a whole word, so "bypass" and "passive" are not secrets.
 */
export const RESPONSE_SECRET_FIELD =
  /private[_-]?key|secret|passw(or)?d|passphrase|(^|[^a-z])pass([^a-z]|$)|api[_-]?key|token|credential/i;

/**
 * Names that match RESPONSE_SECRET_FIELD but describe a secret rather than
 * hold one: ids, names, types, counts, timestamps and flags.
 */
const DESCRIPTOR = /[_-](id|ids|uuid|name|type|count|length|at|date|expires?|expiry|status|enabled|exists|set|required|policy)$/i;

/** True when a response property name holds a secret value. */
export function isSecretKey(key: string): boolean {
  return RESPONSE_SECRET_FIELD.test(key) && !DESCRIPTOR.test(key);
}

const PEM_PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/;
/** Characters of base64 (standard and URL-safe) plus line breaks, which encoders insert. */
const BASE64 = /^[A-Za-z0-9+/_\-\r\n]+={0,2}\s*$/;
/** Shortest base64 worth decoding: a PEM private key header alone is longer. */
const MIN_BASE64 = 40;

/** True when the text is base64 that decodes to a PEM private key. */
function base64PrivateKey(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < MIN_BASE64 || !BASE64.test(trimmed)) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(trimmed.replace(/\s+/g, ""), trimmed.includes("-") || trimmed.includes("_") ? "base64url" : "base64").toString("latin1");
  } catch {
    return false;
  }
  return PEM_PRIVATE_KEY.test(decoded);
}

/** True when a string is or contains a private key (PEM, or PEM in base64). */
export function containsPrivateKey(text: string): boolean {
  return PEM_PRIVATE_KEY.test(text) || base64PrivateKey(text);
}

/**
 * A copy of an API response with secrets replaced by "[REDACTED]" (see the
 * module comment). Booleans, null and empty strings under a secret key are
 * kept: they say whether a secret exists, not what it is.
 */
export function redactResponse(value: unknown): unknown {
  return walk(value, false);
}

function walk(value: unknown, secretKey: boolean): unknown {
  if (typeof value === "string") {
    if (secretKey && value !== "") return REDACTED;
    return containsPrivateKey(value) ? REDACTED : value;
  }
  if (typeof value === "number" || typeof value === "bigint") return secretKey ? REDACTED : value;
  if (Array.isArray(value)) return value.map((v) => walk(v, secretKey));
  if (value && typeof value === "object") {
    // Keys are defined rather than assigned: a "__proto__" key stays a plain key.
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      Object.defineProperty(out, k, { value: walk(v, isSecretKey(k)), enumerable: true, writable: true, configurable: true });
    }
    return out;
  }
  return value;
}

/** Warning printed (stderr) when PARSPACK_SHOW_SECRETS / --show-secrets turns redaction off. */
export const SHOW_SECRETS_WARNING =
  "Warning: secret redaction is OFF (PARSPACK_SHOW_SECRETS / --show-secrets): private keys and passwords from the API will be printed in clear text.";
