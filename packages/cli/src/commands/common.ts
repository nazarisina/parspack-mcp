/** Helpers shared by the command modules. */
import { readFileSync } from "node:fs";
import { Command, Option } from "commander";
import { usageError } from "../errors.js";
import type { Io } from "../io.js";
import { readLine } from "../prompt.js";
import { Runtime, type GlobalOptions } from "../runtime.js";

export interface CliContext {
  io: Io;
  /** Examples per command (shown in --help and in the generated reference). */
  examples: Map<Command, string[]>;
  /** Secrets known before a command runs (environment, --token); scrubbed from commander's own output. */
  secrets?: string[];
  /** --no-color was given (commander's own output follows it too). */
  noColor?: boolean;
}

type Handler = (rt: Runtime, args: any[], opts: Record<string, any>) => Promise<void>;

/** Wrap a command handler: build the runtime from the global and local options. */
export function action(cli: CliContext, handler: Handler) {
  return async (...params: any[]): Promise<void> => {
    const command = params[params.length - 1] as Command;
    const local = command.opts();
    const globals = command.optsWithGlobals() as GlobalOptions;
    const positional = params.slice(0, command.registeredArguments.length);
    await handler(new Runtime(cli.io, globals), positional, local);
  };
}

/** Add a subcommand with a description and examples. */
export function sub(cli: CliContext, parent: Command, spec: string, description: string, examples: string[] = []): Command {
  const cmd = parent.command(spec).description(description);
  if (examples.length > 0) {
    cli.examples.set(cmd, examples);
    cmd.addHelpText("after", `\nExamples:\n${examples.map((e) => `  $ ${e}`).join("\n")}\n`);
  }
  return cmd;
}

/** A command group (no action of its own). */
export function group(cli: CliContext, parent: Command, name: string, description: string): Command {
  return sub(cli, parent, name, description);
}

export function choiceOption(flags: string, description: string, choices: readonly (string | number)[]): Option {
  return new Option(flags, description).choices(choices.map(String));
}

export function int(value: unknown, name: string, options: { min?: number; max?: number } = {}): number {
  const n = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isInteger(n) || (options.min !== undefined && n < options.min) || (options.max !== undefined && n > options.max)) {
    const range = options.min !== undefined && options.max !== undefined ? ` between ${options.min} and ${options.max}` : options.min !== undefined ? ` >= ${options.min}` : "";
    throw usageError(`${name} must be an integer${range}, got "${String(value)}".`);
  }
  return n;
}

/** "true"/"false"/"on"/"off"/"yes"/"no"/"1"/"0" -> boolean. */
export function bool(value: unknown, name: string): boolean {
  const v = String(value ?? "").trim().toLowerCase();
  if (["true", "on", "yes", "1", "enable", "enabled"].includes(v)) return true;
  if (["false", "off", "no", "0", "disable", "disabled"].includes(v)) return false;
  throw usageError(`${name} must be on or off, got "${String(value)}".`);
}

/** A command-line value: JSON when it parses (numbers, booleans, null, arrays, objects), the plain string otherwise. */
export function parseValue(raw: string): unknown {
  const t = raw.trim();
  if (/^(-?\d+(\.\d+)?|true|false|null)$/.test(t) || /^[[{"]/.test(t)) {
    try {
      return JSON.parse(t);
    } catch {
      return raw;
    }
  }
  return raw;
}

/** Keys that would reach Object.prototype through a plain object. */
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** key=value pairs into an object; dotted keys nest (a.b=1 -> {a: {b: 1}}); key:=value keeps the value a string. */
export function parseParams(pairs: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const pair of pairs) {
    const literal = /^([^=:]+):=(.*)$/s.exec(pair);
    const m = literal ?? /^([^=]+)=(.*)$/s.exec(pair);
    if (!m) throw usageError(`Expected key=value, got "${pair}".`);
    const key = m[1]!.trim();
    const value = literal ? m[2]! : parseValue(m[2]!);
    const parts = key.split(".");
    if (parts.some((p) => FORBIDDEN_KEYS.has(p) || p === "")) {
      throw usageError(`Invalid parameter name "${key}".`, "Names cannot be empty or contain __proto__, constructor or prototype; pass such a body with --data.");
    }
    let node = out;
    for (const part of parts.slice(0, -1)) {
      if (!Object.hasOwn(node, part) || !node[part] || typeof node[part] !== "object" || Array.isArray(node[part])) node[part] = {};
      node = node[part] as Record<string, unknown>;
    }
    node[parts[parts.length - 1]!] = value;
  }
  return out;
}

export const collect = (value: string, previous: string[] = []): string[] => [...previous, value];

/** Read all of stdin as text. */
export async function readStdin(io: Io): Promise<string> {
  return new Promise((resolve, reject) => {
    let text = "";
    io.stdin.setEncoding?.("utf8");
    const onData = (chunk: string | Buffer): void => {
      text += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    };
    const done = (): void => {
      io.stdin.removeListener("data", onData);
      io.stdin.removeListener("end", done);
      io.stdin.removeListener("error", fail);
      resolve(text);
    };
    const fail = (error: Error): void => {
      io.stdin.removeListener("data", onData);
      reject(error);
    };
    io.stdin.on("data", onData);
    io.stdin.on("end", done);
    io.stdin.on("error", fail);
    io.stdin.resume();
  });
}

/** --data value: inline JSON, @file.json, or - for stdin. */
export async function readJsonData(io: Io, spec: string, what = "--data"): Promise<unknown> {
  let text: string;
  if (spec === "-") text = await readStdin(io);
  else if (spec.startsWith("@")) {
    try {
      text = readFileSync(spec.slice(1), "utf8");
    } catch (error) {
      throw usageError(`${what}: cannot read ${spec.slice(1)}: ${(error as Error).message}`);
    }
  } else text = spec;
  try {
    return JSON.parse(text);
  } catch (error) {
    throw usageError(`${what} is not valid JSON: ${(error as Error).message}`);
  }
}

/** A text value that may come from a file (@path) or stdin (-). */
export async function readText(io: Io, spec: string, what: string): Promise<string> {
  if (spec === "-") return (await readStdin(io)).trim();
  if (spec.startsWith("@")) {
    try {
      return readFileSync(spec.slice(1), "utf8").trim();
    } catch (error) {
      throw usageError(`${what}: cannot read ${spec.slice(1)}: ${(error as Error).message}`);
    }
  }
  return spec;
}

export { readLine };
