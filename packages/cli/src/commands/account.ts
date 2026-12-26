/** login, logout, profiles, whoami. */
import { callApi, loadConfig, operationsByName, PRODUCTS, PROBES, type Env, type Product } from "@parspack/core";
import type { Command } from "commander";
import { authError, CliError, EXIT, usageError } from "../errors.js";
import type { Io } from "../io.js";
import { getProfile, maskToken, validateProfileName, writeConfig } from "../profiles.js";
import { ask, readLine } from "../prompt.js";
import type { Runtime } from "../runtime.js";
import { USER_AGENT } from "../version.js";
import { action, group, sub, type CliContext } from "./common.js";

export interface ProductProbe {
  product: Product;
  reachable: boolean;
  status: number;
  error?: string;
}

/**
 * Which products a token can reach: one cheap read-only list call per product
 * (in parallel), with only this token configured (product-specific env tokens
 * are ignored so the result describes this token).
 */
export async function probeProducts(io: Io, token: string, timeoutMs?: number): Promise<ProductProbe[]> {
  const env: Env = {};
  for (const [k, v] of Object.entries(io.env)) {
    if (k.startsWith("PARSPACK_") && /(TOKEN|API_KEY)$/.test(k)) continue;
    if (k.startsWith("PARSPACK_BASE_URL_") || k === "PARSPACK_LANG") env[k] = v;
  }
  env.PARSPACK_API_TOKEN = token;
  env.PARSPACK_MAX_RETRIES = "0";
  if (timeoutMs) env.PARSPACK_TIMEOUT_MS = String(timeoutMs);
  const config = loadConfig(env, { userAgent: USER_AGENT });
  const byName = operationsByName();
  return Promise.all(
    PRODUCTS.map(async (product) => {
      const probe = PROBES[product];
      const op = byName.get(probe.operation)!;
      const args = op.pagination?.perPage ? { ...probe.args, [op.pagination.perPage]: 1 } : probe.args;
      const res = await callApi(op, args, config, io.fetch ? { fetch: io.fetch } : {});
      return { product, reachable: res.ok, status: res.status, ...(res.ok ? {} : { error: (res.error ?? "").split("\n")[0] }) };
    }),
  );
}

function probeSummary(probes: ProductProbe[]): Record<string, string> {
  return Object.fromEntries(
    probes.map((p) => [p.product, p.reachable ? "ok" : p.status === 401 ? "unauthorized (401)" : p.status === 403 ? "no access (403)" : p.status ? `error (HTTP ${p.status})` : "unreachable"]),
  );
}

async function readToken(rt: Runtime, withToken: boolean): Promise<string> {
  if (withToken) {
    const line = await readLine(rt.io.stdin);
    return line.trim();
  }
  if (!rt.interactive) {
    throw usageError("No terminal to prompt for the token.", 'Pipe it in instead: echo "$PARSPACK_TOKEN" | parspack login --with-token');
  }
  rt.info("Create an API token in the Parspack panel (Profile > API tokens). Input is hidden.");
  return ask(rt.io.stdin, rt.io.stderr, "Parspack API token: ", true);
}

export function registerAccount(cli: CliContext, program: Command): void {
  sub(cli, program, "login", "Save an API token in a profile (hidden prompt), after checking it with a cheap read-only call", [
    "parspack login",
    "parspack login --profile work",
    'echo "$PARSPACK_TOKEN" | parspack login --with-token --profile ci',
  ])
    .option("--with-token", "read the token from stdin instead of prompting")
    .option("--no-verify", "save without checking the token against the API")
    .action(
      action(cli, async (rt, _args, opts) => {
        if (rt.dryRun) throw usageError("login does not support --dry-run.");
        const profile = validateProfileName(rt.opts.profile ?? rt.io.env.PARSPACK_PROFILE ?? "default");
        const token = (await readToken(rt, Boolean(opts.withToken))).replace(/^Bearer\s+/i, "");
        if (token.length < 8) throw usageError("That does not look like a Parspack API token (too short).");
        let products: string[] | undefined;
        if (opts.verify !== false) {
          rt.info(rt.colors.dim("Checking the token…"));
          const probes = await probeProducts(rt.io, token, rt.config.timeoutMs);
          const reachable = probes.filter((p) => p.reachable).map((p) => p.product);
          if (reachable.length === 0) {
            if (probes.some((p) => p.status === 401)) throw authError("The API rejected this token (HTTP 401); nothing was saved.", "Copy the token again from the Parspack panel.");
            if (probes.every((p) => p.status === 0)) {
              throw new CliError("Could not reach the Parspack API; nothing was saved.", EXIT.API, "Check your network, or save without checking: parspack login --no-verify");
            }
            throw authError("The token cannot read any product (403 everywhere); nothing was saved.", "Enable permissions for the token in the Parspack panel, or use --no-verify.");
          }
          products = reachable;
        }
        const stored = rt.stored;
        stored.profiles[profile] = { token, ...(products ? { products } : {}), saved_at: new Date().toISOString() };
        stored.active = profile;
        writeConfig(rt.configFile, stored);
        const result = { profile, active: true, token: maskToken(token), config_file: rt.configFile, ...(products ? { products } : {}) };
        if (rt.format === "table") {
          rt.io.stdout.write(
            `${rt.colors.green("✓")} Saved token ${maskToken(token)} as profile "${profile}" (active)${products ? `; it can reach: ${products.join(", ")}` : ""}.\n`,
          );
        } else rt.print(result);
      }),
    );

  sub(cli, program, "logout", "Remove the saved token of a profile (default: the active profile)", ["parspack logout", "parspack logout --profile work"]).action(
    action(cli, async (rt) => {
      const stored = rt.stored;
      const profile = rt.profileName;
      if (!getProfile(stored, profile)) throw usageError(`No saved profile "${profile}".`, "List profiles with `parspack profiles list`.");
      delete stored.profiles[profile];
      if (stored.active === profile) {
        const next = Object.keys(stored.profiles)[0];
        if (next) stored.active = next;
        else delete stored.active;
      }
      writeConfig(rt.configFile, stored);
      if (rt.format === "table") rt.io.stdout.write(`${rt.colors.green("✓")} Removed profile "${profile}".${stored.active ? ` Active profile: ${stored.active}.` : ""}\n`);
      else rt.print({ removed: profile, active: stored.active ?? null });
      if (rt.io.env.PARSPACK_API_TOKEN) rt.warn("PARSPACK_API_TOKEN is still set in your environment and takes precedence over profiles.");
    }),
  );

  const profiles = group(cli, program, "profiles", "Manage saved profiles (one token each)");
  sub(cli, profiles, "list", "List saved profiles", ["parspack profiles list"]).action(
    action(cli, async (rt) => {
      const stored = rt.stored;
      const rows = Object.entries(stored.profiles).map(([name, p]) => ({
        name,
        active: name === stored.active,
        token: maskToken(p.token),
        products: p.products ?? null,
        saved_at: p.saved_at ?? null,
      }));
      rt.print(rows, {
        columns: [
          { header: "NAME", get: "name" },
          { header: "ACTIVE", get: (r: any) => (r.active ? "*" : "") },
          { header: "TOKEN", get: "token" },
          { header: "PRODUCTS", get: "products" },
          { header: "SAVED", get: "saved_at" },
        ],
        emptyText: "No profiles yet. Run `parspack login`.",
      });
    }),
  );
  sub(cli, profiles, "use <name>", "Make a profile the active one", ["parspack profiles use work"]).action(
    action(cli, async (rt, [name]) => {
      const stored = rt.stored;
      if (!getProfile(stored, name)) throw usageError(`No saved profile "${name}".`, "List profiles with `parspack profiles list`.");
      stored.active = name;
      writeConfig(rt.configFile, stored);
      if (rt.format === "table") rt.io.stdout.write(`${rt.colors.green("✓")} Active profile: ${name}\n`);
      else rt.print({ active: name });
    }),
  );
  sub(cli, profiles, "remove <name>", "Delete a saved profile", ["parspack profiles remove old"]).action(
    action(cli, async (rt, [name]) => {
      const stored = rt.stored;
      if (!getProfile(stored, name)) throw usageError(`No saved profile "${name}".`);
      delete stored.profiles[name];
      if (stored.active === name) {
        const next = Object.keys(stored.profiles)[0];
        if (next) stored.active = next;
        else delete stored.active;
      }
      writeConfig(rt.configFile, stored);
      if (rt.format === "table") rt.io.stdout.write(`${rt.colors.green("✓")} Removed profile "${name}".\n`);
      else rt.print({ removed: name, active: stored.active ?? null });
    }),
  );

  sub(cli, program, "whoami", "Show the profile and token in use (masked) and which products the token can reach", [
    "parspack whoami",
    "parspack whoami --offline",
    "parspack whoami -o json",
  ])
    .option("--offline", "do not call the API; only show where the token comes from")
    .action(
      action(cli, async (rt, _args, opts) => {
        const token = rt.token;
        if (!token) throw authError("No token configured.", "Run `parspack login`, or set PARSPACK_API_TOKEN.");
        const info: Record<string, unknown> = {
          profile: token.source === "profile" ? token.profile : null,
          token_source: token.source === "flag" ? "--token flag" : token.source === "env" ? "PARSPACK_API_TOKEN" : `profile "${token.profile}"`,
          token: maskToken(token.token),
          config_file: rt.configFile,
        };
        if (!opts.offline && !rt.dryRun) {
          info.products = probeSummary(await probeProducts(rt.io, token.token, rt.config.timeoutMs));
        }
        if (rt.format === "table") {
          const products = info.products as Record<string, string> | undefined;
          const { products: _p, ...rest } = info;
          rt.print(rest);
          if (products) {
            rt.io.stdout.write("\n");
            rt.print(
              Object.entries(products).map(([product, access]) => ({ product, access })),
              { columns: [{ header: "PRODUCT", get: "product" }, { header: "ACCESS", get: (r: any) => (r.access === "ok" ? rt.colors.green("ok") : r.access) }] },
            );
          }
        } else rt.print(info);
      }),
    );
}
