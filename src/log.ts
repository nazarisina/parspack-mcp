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
 * PARSPACK_DEBUG logging. Always stderr: stdout is the MCP channel in stdio
 * mode, so a single stray byte there corrupts the protocol stream. Every
 * PARSPACK_* token, API key and secret in the environment is redacted, plus
 * any extra secrets passed in.
 */
export function debug(config: Pick<Config, "debug" | "env">, message: string, extraSecrets: readonly string[] = []): void {
  if (!config.debug) return;
  const text = redact(message, [...secretsFromEnv(config.env), ...extraSecrets]);
  process.stderr.write(`[parspack-mcp ${new Date().toISOString()}] ${text}\n`);
}
