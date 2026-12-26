import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Command } from "commander";
import { describe, expect, it } from "vitest";
import { generate } from "../scripts/docs.js";
import type { CliContext } from "../src/commands/common.js";
import { buildProgram } from "../src/program.js";
import { VERSION } from "../src/version.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string): string => readFileSync(join(root, p), "utf8").replace(/\r\n/g, "\n");
const PAGES = ["getting-started", "commands", "configuration", "safety", "scripting", "recipes", "troubleshooting", "faq"];

function leaves(cmd: Command): Command[] {
  return cmd.commands.length === 0 ? [cmd] : cmd.commands.flatMap(leaves);
}

describe("CLI documentation", () => {
  it("has an up-to-date generated command reference in both languages", () => {
    expect(read("docs/en/commands.md")).toBe(generate("en"));
    expect(read("docs/fa/commands.md")).toBe(generate("fa"));
  });

  it("gives every command examples in --help", () => {
    const cli: CliContext = { io: { stdout: { write: () => true }, stderr: { write: () => true } } as never, examples: new Map() };
    const program = buildProgram(cli);
    const missing = program.commands.flatMap(leaves).filter((c) => !(cli.examples.get(c)?.length));
    expect(missing.map((c) => c.name())).toEqual([]);
  });

  it("has every page in English and Persian, Persian wrapped right-to-left", () => {
    for (const page of PAGES) {
      expect(existsSync(join(root, "docs", "en", `${page}.md`)), `en/${page}`).toBe(true);
      const fa = read(`docs/fa/${page}.md`);
      expect(fa.startsWith('<div dir="rtl">'), `fa/${page}`).toBe(true);
    }
    for (const page of PAGES) {
      expect(read("README.md"), page).toContain(`docs/en/${page}.md`);
      expect(read("README.fa.md"), page).toContain(`docs/fa/${page}.md`);
    }
  });

  it("carries the unofficial disclaimer in both languages", () => {
    expect(read("README.md")).toMatch(/not affiliated with/i);
    expect(read("README.fa.md")).toContain("غیررسمی");
    expect(read("docs/en/faq.md")).toMatch(/not affiliated with/i);
    expect(read("docs/fa/faq.md")).toContain("غیررسمی");
  });

  it("documents the variables the CLI reads and keeps the version in sync", () => {
    const sources = ["src/runtime.ts", "src/profiles.ts"].map(read).join("\n");
    // PARSPACK_MAX_RESPONSE_CHARS only appears in a hint the CLI rewrites (it does not truncate output).
    const vars = new Set([...sources.matchAll(/PARSPACK_[A-Z_]+/g)].map((m) => m[0]).filter((v) => !v.endsWith("_") && v !== "PARSPACK_MAX_RESPONSE_CHARS"));
    for (const v of vars) {
      expect(read("docs/en/configuration.md"), v).toContain(v);
      expect(read("docs/fa/configuration.md"), v).toContain(v);
    }
    const pkg = JSON.parse(read("package.json"));
    expect(VERSION).toBe(pkg.version);
    expect(read("CHANGELOG.md")).toContain(`## [${pkg.version}]`);
  });
});
