/**
 * Damerau-Levenshtein distance (optimal string alignment: insert, delete,
 * substitute, transpose adjacent; cost 1 each) and the SSL-004 matcher.
 */
export function damerauLevenshtein(a: string, b: string): number {
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[n]![m]!;
}

/** Names compared by SSL-004: lowercase, without a leading "*." and "www.". */
export function comparableName(name: string): string {
  return name.trim().toLowerCase().replace(/\.$/, "").replace(/^\*\./, "").replace(/^www\./, "");
}

/** True when `name` equals `base` or is a subdomain of it. */
export const matchesBase = (name: string, base: string): boolean => name === base || name.endsWith(`.${base}`);

/** Suffixes of whole labels with at least two labels ("a.b.c" -> "a.b.c", "b.c"). */
export function labelSuffixes(name: string): string[] {
  const labels = name.split(".").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i <= labels.length - 2; i++) out.push(labels.slice(i).join("."));
  return out;
}

export interface NearMatch {
  name: string;
  suffix: string;
  base: string;
  distance: number;
}

/** The closest (suffix, base) pair over all names and base domains, or undefined when there is none. */
export function closestBase(names: readonly string[], bases: readonly string[]): NearMatch | undefined {
  let best: NearMatch | undefined;
  for (const name of names) {
    for (const suffix of labelSuffixes(name)) {
      for (const base of bases) {
        const distance = damerauLevenshtein(suffix, base);
        if (!best || distance < best.distance || (distance === best.distance && base < best.base)) best = { name, suffix, base, distance };
      }
    }
  }
  return best;
}
