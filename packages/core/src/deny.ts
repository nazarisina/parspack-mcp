/**
 * PARSPACK_DENY_OPERATIONS matching: operation names or glob patterns that
 * are hard-blocked regardless of every other safety setting.
 */

const cache = new Map<string, RegExp>();

/** A glob (`*` = any characters, `?` = one character) as an anchored, case-insensitive RegExp. */
export function globToRegExp(pattern: string): RegExp {
  let re = cache.get(pattern);
  if (!re) {
    const body = pattern
      .split("")
      .map((ch) => (ch === "*" ? ".*" : ch === "?" ? "." : ch.replace(/[.+^${}()|[\]\\]/g, "\\$&")))
      .join("");
    re = new RegExp(`^${body}$`, "i");
    cache.set(pattern, re);
  }
  return re;
}

/** The first deny pattern that matches the operation name, or undefined. */
export function deniedBy(name: string, patterns: readonly string[] | undefined): string | undefined {
  if (!patterns || patterns.length === 0) return undefined;
  return patterns.find((p) => globToRegExp(p).test(name));
}

/** Operation names matched by a pattern (for diagnostics: patterns that match nothing are likely typos). */
export function matchingNames(pattern: string, names: readonly string[]): string[] {
  const re = globToRegExp(pattern);
  return names.filter((n) => re.test(n));
}
