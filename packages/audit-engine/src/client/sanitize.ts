/**
 * Secrets never enter the inventory (section 4.5): some read-only responses
 * carry private keys and passwords. Matching properties are deleted (not
 * masked) at any depth before any other code sees the payload.
 */
export const GLOBAL_SECRET_KEYS: readonly string[] = [
  "private_key",
  "credentials",
  "certificate",
  "ca_bundle",
  "cab",
  "password",
  "admin_password",
  "db_password",
  "epp_code",
  "secret",
  "token",
];

export const OPERATION_SECRET_KEYS: Readonly<Record<string, readonly string[]>> = {
  hosting_list_of_domains_ssl_status: ["key"],
};

function strip(value: unknown, keys: ReadonlySet<string>): unknown {
  if (Array.isArray(value)) return value.map((v) => strip(v, keys));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (keys.has(k.toLowerCase())) continue;
      out[k] = strip(v, keys);
    }
    return out;
  }
  return value;
}

/** A deep copy of the payload without secret-bearing properties. */
export function sanitize(operation: string, payload: unknown): unknown {
  const keys = new Set([...GLOBAL_SECRET_KEYS, ...(OPERATION_SECRET_KEYS[operation] ?? [])]);
  return strip(payload, keys);
}
