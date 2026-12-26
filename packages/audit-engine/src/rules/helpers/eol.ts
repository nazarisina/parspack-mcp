/**
 * End-of-life tables (section 7.7). Date-driven: rules compare against the
 * audit's clock, so they stay correct as time passes.
 *
 * Sources (checked when this file was written):
 * - Ubuntu:  https://ubuntu.com/about/release-cycle (end of standard support)
 * - Debian:  https://wiki.debian.org/LTS (end of LTS)
 * - CentOS:  https://www.centos.org/centos-linux-eol/
 * - PHP:     https://www.php.net/eol.php and https://www.php.net/supported-versions.php
 */
export interface EolEntry {
  /** Distribution (lowercase) for OS entries; "php" for PHP. */
  family: string;
  version: string;
  name: string;
  eol: string;
}

/** Sorted by family, then by version. */
export const OS_EOL: readonly EolEntry[] = [
  { family: "centos", version: "6", name: "CentOS 6", eol: "2020-11-30" },
  { family: "centos", version: "7", name: "CentOS 7", eol: "2024-06-30" },
  { family: "centos", version: "8", name: "CentOS 8", eol: "2021-12-31" },
  { family: "debian", version: "9", name: "Debian 9", eol: "2022-06-30" },
  { family: "debian", version: "10", name: "Debian 10", eol: "2024-06-30" },
  { family: "ubuntu", version: "16.04", name: "Ubuntu 16.04", eol: "2021-04-30" },
  { family: "ubuntu", version: "18.04", name: "Ubuntu 18.04", eol: "2023-05-31" },
  { family: "ubuntu", version: "20.04", name: "Ubuntu 20.04", eol: "2025-05-31" },
];

export const PHP_EOL: readonly EolEntry[] = [
  { family: "php", version: "5.6", name: "PHP 5.6", eol: "2018-12-31" },
  { family: "php", version: "7.0", name: "PHP 7.0", eol: "2019-01-10" },
  { family: "php", version: "7.1", name: "PHP 7.1", eol: "2019-12-01" },
  { family: "php", version: "7.2", name: "PHP 7.2", eol: "2020-11-30" },
  { family: "php", version: "7.3", name: "PHP 7.3", eol: "2021-12-06" },
  { family: "php", version: "7.4", name: "PHP 7.4", eol: "2022-11-28" },
  { family: "php", version: "8.0", name: "PHP 8.0", eol: "2023-11-26" },
  { family: "php", version: "8.1", name: "PHP 8.1", eol: "2025-12-31" },
  { family: "php", version: "8.2", name: "PHP 8.2", eol: "2026-12-31" },
  { family: "php", version: "8.3", name: "PHP 8.3", eol: "2027-12-31" },
];

const FAMILIES: Record<string, string> = { ubuntu: "ubuntu", debian: "debian", centos: "centos" };

/** The OS entry for a VM image: distribution plus the first version number in slug or name. */
export function osEol(image: { distribution?: string; name?: string; slug?: string }): EolEntry | undefined {
  const texts = [image.distribution, image.slug, image.name].filter((t): t is string => typeof t === "string");
  const family = (() => {
    const d = image.distribution?.toLowerCase().trim();
    if (d && FAMILIES[d]) return FAMILIES[d];
    for (const t of texts) {
      const hit = Object.keys(FAMILIES).find((f) => t.toLowerCase().includes(f));
      if (hit) return FAMILIES[hit];
    }
    return undefined;
  })();
  if (!family) return undefined;
  for (const text of [image.slug, image.name]) {
    if (!text) continue;
    const version = firstVersion(text.toLowerCase(), family);
    if (!version) continue;
    return OS_EOL.find((e) => e.family === family && e.version === version);
  }
  return undefined;
}

function firstVersion(text: string, family: string): string | undefined {
  if (family === "ubuntu") {
    // "ubuntu-20-04-x64", "20.04 (LTS) x64", "Ubuntu24-x64"
    const m = /(\d{2})[.-](\d{2})(?!\d)/.exec(text) ?? /(?:^|\D)(\d{2})(?=\D|$)/.exec(text);
    if (!m) return undefined;
    return m[2] !== undefined ? `${m[1]}.${m[2]}` : `${m[1]}.04`;
  }
  const m = /(\d+)/.exec(text);
  return m?.[1];
}

/** The PHP entry for a version string ("7.4", "7.4.33", "php74"). */
export function phpEol(version: string): EolEntry | undefined {
  const m = /(\d)\.?(\d)/.exec(version);
  if (!m) return undefined;
  return PHP_EOL.find((e) => e.version === `${m[1]}.${m[2]}`);
}
