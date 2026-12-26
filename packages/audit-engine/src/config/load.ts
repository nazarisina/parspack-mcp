/** Find and parse .parspack-audit.yml (section 11.2). */
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { parse } from "yaml";
import { UsageError } from "../types.js";
import { validateConfig, type AuditConfig } from "./schema.js";

export const CONFIG_NAMES = [".parspack-audit.yml", ".parspack-audit.yaml"];

export interface LoadedConfig {
  /** Path as given (or the default name found), for reports. */
  path: string;
  config: AuditConfig;
}

export interface FindOptions {
  cwd: string;
  /** -c / --config, else PARSPACK_AUDIT_CONFIG. */
  explicit?: string;
  disabled?: boolean;
  now: number;
}

export function parseConfigText(text: string, source: string, now: number): AuditConfig {
  let raw: unknown;
  try {
    raw = parse(text, { prettyErrors: true });
  } catch (error) {
    throw new UsageError(`Cannot parse ${source}: ${(error as Error).message.split("\n")[0]}`);
  }
  if (raw === null || raw === undefined) throw new UsageError(`${source} is empty; it needs at least "version: 1"`);
  try {
    return validateConfig(raw, now);
  } catch (error) {
    if (error instanceof UsageError) throw new UsageError(`${source}: ${error.message}`, error.hint);
    throw error;
  }
}

export function loadConfigFile(o: FindOptions): LoadedConfig | null {
  if (o.disabled) return null;
  const candidates = o.explicit ? [o.explicit] : CONFIG_NAMES;
  for (const name of candidates) {
    const full = isAbsolute(name) ? name : join(o.cwd, name);
    if (!existsSync(full)) {
      if (o.explicit) throw new UsageError(`Config file not found: ${name}`);
      continue;
    }
    let text: string;
    try {
      text = readFileSync(full, "utf8");
    } catch (error) {
      throw new UsageError(`Cannot read ${name}: ${(error as Error).message}`);
    }
    return { path: name, config: parseConfigText(text, name, o.now) };
  }
  return null;
}
