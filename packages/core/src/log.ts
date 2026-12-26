import { secretsFromEnv, type Config } from "./config.js";

/** Replace every secret (4+ characters) in `text` with [REDACTED]. */
export function redact(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret.length >= 4) out = out.split(secret).join("[REDACTED]");
  }
  return out;
}

/**
 * Field names whose values are credentials: passwords, passphrases, secrets,
 * tokens, private keys and API keys ("password", "new_password",
 * "password_confirmation", "ssl_passphrase", "client_secret", "api_key", …).
 */
export const SECRET_FIELD = /(^|[^a-z])pass(word|wd|phrase)?([^a-z]|$)|passw(or)?d|secret|token|private[_-]?key|api[_-]?key/i;

/**
 * A copy of a JSON value with secret-looking scalar fields (see SECRET_FIELD)
 * replaced by "[REDACTED]". Used for dry-run previews and debug logs, never
 * for the request that is actually sent.
 */
export function redactSecretFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecretFields);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    const masked = SECRET_FIELD.test(k) && v !== null && v !== "" && typeof v !== "object" ? "[REDACTED]" : redactSecretFields(v);
    Object.defineProperty(out, k, { value: masked, enumerable: true, writable: true, configurable: true });
  }
  return out;
}

/**
 * PARSPACK_DEBUG logging. Always stderr: stdout is the MCP channel in stdio
 * mode, so a single stray byte there corrupts the protocol stream. Every
 * PARSPACK_* token, API key and secret in the environment is redacted, plus
 * any extra secrets passed in.
 */
export function debug(
  config: Pick<Config, "debug" | "env"> & { userAgent?: string },
  message: string,
  extraSecrets: readonly string[] = [],
): void {
  if (!config.debug) return;
  const text = redact(message, [...secretsFromEnv(config.env), ...extraSecrets]);
  const name = config.userAgent?.split("/")[0] || "parspack";
  process.stderr.write(`[${name} ${new Date().toISOString()}] ${text}\n`);
}
