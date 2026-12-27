/**
 * Profiles and token resolution.
 *
 * Config file: $PARSPACK_CONFIG_DIR/config.json if set, else
 *   Windows:     %APPDATA%\parspack\config.json
 *   Linux/macOS: $XDG_CONFIG_HOME/parspack/config.json (default ~/.config/parspack/config.json)
 * The directory is created with mode 0700 and the file with 0600 where the OS supports it.
 *
 * Token order: --token flag, PARSPACK_API_TOKEN, the active profile.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, win32 } from "node:path";
import { usageError } from "./errors.js";
import type { Io } from "./io.js";

export interface Profile {
  token: string;
  /** Products this token reached when it was saved (from `parspack login`). */
  products?: string[];
  saved_at?: string;
}

export interface StoredConfig {
  active?: string;
  profiles: Record<string, Profile>;
}

export const DEFAULT_PROFILE = "default";

/**
 * On Windows, an MSYS / Git Bash / Cygwin path ("/c/Users/x", "\c\Users\x",
 * "/cygdrive/c/Users/x", "/mnt/c/Users/x") as a normal Windows path
 * ("C:\Users\x"). Git Bash passes HOME and variables set in the shell in that
 * form, and path.join would turn them into "\c\Users\x". Other paths unchanged.
 */
export function windowsPath(path: string, platform: string): string {
  if (platform !== "win32") return path;
  const m = /^[\\/](?:(?:cygdrive|mnt)[\\/])?([a-zA-Z])(?:[\\/](.*))?$/s.exec(path);
  if (!m) return path;
  return win32.normalize(`${m[1]!.toUpperCase()}:\\${m[2] ?? ""}`);
}

export function configDir(io: Pick<Io, "env" | "platform" | "homedir">): string {
  const override = io.env.PARSPACK_CONFIG_DIR?.trim();
  if (override) return windowsPath(override, io.platform);
  if (io.platform === "win32") {
    const appData = windowsPath(io.env.APPDATA?.trim() || join(windowsPath(io.homedir, io.platform), "AppData", "Roaming"), io.platform);
    return join(appData, "parspack");
  }
  const xdg = io.env.XDG_CONFIG_HOME?.trim();
  return join(xdg || join(io.homedir, ".config"), "parspack");
}

export function configPath(io: Pick<Io, "env" | "platform" | "homedir">): string {
  return join(configDir(io), "config.json");
}

export function readConfig(path: string): StoredConfig {
  if (!existsSync(path)) return { profiles: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw usageError(`Cannot read ${path}: ${(error as Error).message}`, "Fix or delete the file, then run `parspack login` again.");
  }
  const obj = (parsed && typeof parsed === "object" ? parsed : {}) as Partial<StoredConfig>;
  const profiles: Record<string, Profile> = {};
  for (const [name, value] of Object.entries(obj.profiles ?? {})) {
    // "__proto__" would replace the prototype of `profiles` (every name would inherit its token).
    if (name === "__proto__") continue;
    if (value && typeof value === "object" && typeof (value as Profile).token === "string") profiles[name] = value as Profile;
  }
  return { ...(typeof obj.active === "string" ? { active: obj.active } : {}), profiles };
}

/** The saved profile with this name (own entries only: "constructor" or "toString" are not profiles). */
export function getProfile(stored: StoredConfig, name: string): Profile | undefined {
  return Object.hasOwn(stored.profiles, name) ? stored.profiles[name] : undefined;
}

/** Write atomically with owner-only permissions (0600; the directory 0700). */
export function writeConfig(path: string, config: StoredConfig): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  try {
    chmodSync(tmp, 0o600);
  } catch {
    // Windows: POSIX modes do not apply; the file lives in the user's profile directory.
  }
  renameSync(tmp, path);
}

export function validateProfileName(name: string): string {
  const n = name.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(n)) {
    throw usageError(`Invalid profile name "${name}". Use letters, digits, ".", "_" and "-" (max 64).`);
  }
  return n;
}

export type TokenSource = "flag" | "env" | "profile";

export interface ResolvedToken {
  token: string;
  source: TokenSource;
  /** Profile name when the token comes from a profile. */
  profile?: string;
}

/** The profile in use: --profile, then PARSPACK_PROFILE, then the active profile, then "default". */
export function selectedProfile(flag: string | undefined, env: Io["env"], stored: StoredConfig): string {
  return flag?.trim() || env.PARSPACK_PROFILE?.trim() || stored.active || DEFAULT_PROFILE;
}

const clean = (t: string | undefined): string | undefined => t?.trim().replace(/^Bearer\s+/i, "") || undefined;

/** --token, then PARSPACK_API_TOKEN, then the selected profile. */
export function resolveToken(input: { flag?: string; env: Io["env"]; stored: StoredConfig; profile: string }): ResolvedToken | undefined {
  const flag = clean(input.flag);
  if (flag) return { token: flag, source: "flag" };
  const env = clean(input.env.PARSPACK_API_TOKEN);
  if (env) return { token: env, source: "env" };
  const stored = clean(getProfile(input.stored, input.profile)?.token);
  if (stored) return { token: stored, source: "profile", profile: input.profile };
  return undefined;
}

/** "abcd…wxyz" (never more than 4 + 4 characters of the token). */
export function maskToken(token: string): string {
  if (token.length <= 12) return `${"*".repeat(Math.max(4, token.length - 2))}${token.slice(-2)}`;
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}
