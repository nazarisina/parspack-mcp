/**
 * Token from the environment or a saved profile (section 11.1). A read-only
 * copy of the read side of packages/cli/src/profiles.ts (configDir, readConfig,
 * selectedProfile); the files are compatible. There is no --token flag.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Env } from "@parspack/core";
import { UsageError } from "../types.js";

export interface Profile {
  token: string;
  products?: string[];
  saved_at?: string;
}
export interface StoredConfig {
  active?: string;
  profiles: Record<string, Profile>;
}
export interface PlatformInfo {
  env: Env;
  platform: NodeJS.Platform;
  homedir: string;
}

export const DEFAULT_PROFILE = "default";

export function configDir(io: PlatformInfo): string {
  const override = io.env.PARSPACK_CONFIG_DIR?.trim();
  if (override) return override;
  if (io.platform === "win32") {
    const appData = io.env.APPDATA?.trim() || join(io.homedir, "AppData", "Roaming");
    return join(appData, "parspack");
  }
  const xdg = io.env.XDG_CONFIG_HOME?.trim();
  return join(xdg || join(io.homedir, ".config"), "parspack");
}

export const configPath = (io: PlatformInfo): string => join(configDir(io), "config.json");

export function readConfig(path: string): StoredConfig {
  if (!existsSync(path)) return { profiles: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new UsageError(`Cannot read ${path}: ${(error as Error).message}`, "Fix or delete the file, then run `parspack login` again.");
  }
  const obj = (parsed && typeof parsed === "object" ? parsed : {}) as Partial<StoredConfig>;
  const profiles: Record<string, Profile> = {};
  for (const [name, value] of Object.entries(obj.profiles ?? {})) {
    if (value && typeof value === "object" && typeof (value as Profile).token === "string") profiles[name] = value as Profile;
  }
  return { ...(typeof obj.active === "string" ? { active: obj.active } : {}), profiles };
}

/** --profile, then PARSPACK_PROFILE, then the active profile, then "default". */
export function selectedProfile(flag: string | undefined, env: Env, stored: StoredConfig): string {
  return flag?.trim() || env.PARSPACK_PROFILE?.trim() || stored.active || DEFAULT_PROFILE;
}

const clean = (t: string | undefined): string | undefined => t?.trim().replace(/^Bearer\s+/i, "") || undefined;

export interface ResolvedToken {
  token: string;
  source: "env" | "profile";
  profile?: string;
}

/** PARSPACK_API_TOKEN, then the selected profile. */
export function resolveToken(io: PlatformInfo, profileFlag?: string): { token?: ResolvedToken; profile: string } {
  const env = clean(io.env.PARSPACK_API_TOKEN);
  const stored = readConfig(configPath(io));
  const profile = selectedProfile(profileFlag, io.env, stored);
  if (env) return { token: { token: env, source: "env" }, profile };
  const saved = clean(stored.profiles[profile]?.token);
  if (saved) return { token: { token: saved, source: "profile", profile }, profile };
  if (profileFlag && !stored.profiles[profile]) {
    throw new UsageError(`Profile "${profile}" not found in ${configPath(io)}`, "Run `parspack login --profile <name>` or check the name.");
  }
  return { profile };
}
