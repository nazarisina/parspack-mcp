/** Documentation and version consistency. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DOCUMENTED_FLAGS, ENGINE_VERSION, ENV_VARS, RULES } from "@parspack/audit-engine";
import { VERSION } from "../src/version.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const pkg = JSON.parse(read("package.json")) as { version: string };

describe("versions", () => {
  it("package.json, VERSION, ENGINE_VERSION and the changelog agree", () => {
    expect(VERSION).toBe(pkg.version);
    expect(ENGINE_VERSION).toBe(pkg.version);
    expect(read("CHANGELOG.md")).toContain(`## ${pkg.version}`);
  });
});

describe("docs", () => {
  it.each(["en", "fa"])("%s configuration.md documents every flag and environment variable", (lang) => {
    const text = read(`docs/${lang}/configuration.md`);
    for (const flag of DOCUMENTED_FLAGS) expect(text, flag).toContain(`\`${flag}`);
    for (const v of ENV_VARS) expect(text, v).toContain(v);
  });

  it.each(["en", "fa"])("%s rules.md has a section per rule", (lang) => {
    const text = read(`docs/${lang}/rules.md`);
    for (const r of RULES) expect(text, r.id).toContain(`### ${r.id} `);
  });

  it("both READMEs exist, link each other and contain no placeholder", () => {
    const en = read("README.md");
    const fa = read("README.fa.md");
    expect(en).toContain("README.fa.md");
    expect(fa).toContain("README.md");
    for (const t of [en, fa]) expect(t).not.toMatch(/TODO/);
  });

  it("generated docs and the schema are up to date", () => {
    expect(() => execFileSync(process.execPath, [resolve(root, "../../node_modules/tsx/dist/cli.mjs"), "scripts/docs.ts", "--check"], { cwd: root, stdio: "pipe" })).not.toThrow();
  });
});
