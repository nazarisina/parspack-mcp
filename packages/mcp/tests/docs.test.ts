import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { oneLine, REFERENCE_FILES, renderAll } from "../scripts/docs.js";
import { op, operations } from "./helpers.js";

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("generated tools reference", () => {
  const rendered = renderAll(operations);

  it("docs/tools-reference*.md are up to date (run `npm run docs` if this fails)", () => {
    expect(read(REFERENCE_FILES.en), "docs/tools-reference.md is stale: run npm run docs").toBe(rendered.en);
    expect(read(REFERENCE_FILES.fa), "docs/tools-reference.fa.md is stale: run npm run docs").toBe(rendered.fa);
  });

  it("lists every operation once per language, with badges", () => {
    for (const o of operations) {
      expect(rendered.en.split(`| \`${o.name}\` |`).length - 1, o.name).toBe(1);
      expect(rendered.fa.split(`| \`${o.name}\` |`).length - 1, o.name).toBe(1);
    }
    expect(rendered.en).toContain("| `server_destroy_an_existing_vm` | DELETE | `/api/public/v1/vms/{id}` |");
    expect(rendered.en).toMatch(/\| `hosting_restore_backup` .*🔴 ⚠️ \|/);
    expect(rendered.en).toMatch(/\| `domain_register_domain` .*💰 \|/);
    expect(rendered.en).toContain("`parspack_account_overview`");
  });

  it("uses Persian headings and badges in the Persian version, keeping descriptions from the spec", () => {
    expect(rendered.fa).toContain('<div dir="rtl">');
    expect(rendered.fa).toContain("# مرجع ابزارها");
    expect(rendered.fa).toContain("## سرور ابری");
    expect(rendered.fa).toContain("### ماشین‌های مجازی · VMs (7)");
    expect(rendered.fa).toContain("فقط‌خواندنی");
    expect(rendered.fa).toContain(oneLine(op("server_list_all_vms")));
  });

  it("one-line descriptions are short and drop the structured tail", () => {
    for (const o of operations) {
      const line = oneLine(o);
      expect(line.length, o.name).toBeLessThanOrEqual(161);
      expect(line, o.name).not.toContain("[GET ");
      expect(line, o.name).not.toContain(" › ");
    }
  });
});

describe("documentation set", () => {
  const pages = ["getting-started", "configuration", "safety", "confirmation", "multi-tenant", "tool-modes", "examples", "troubleshooting", "faq"];
  const products = ["cloud-server", "cdn", "ssl", "domains", "hosting", "paas"];

  it("has matching English and Persian pages", () => {
    for (const lang of ["en", "fa"]) {
      for (const page of [...pages, ...products.map((p) => `products/${p}`)]) {
        expect(existsSync(new URL(`../docs/${lang}/${page}.md`, import.meta.url)), `docs/${lang}/${page}.md`).toBe(true);
      }
    }
    for (const file of ["README.md", "README.fa.md", "CHANGELOG.md", "../../CONTRIBUTING.md", "../../SECURITY.md"]) {
      expect(existsSync(new URL(`../${file}`, import.meta.url)), file).toBe(true);
    }
  });

  it("documents every environment variable the server reads", () => {
    const configuration = read("docs/en/configuration.md");
    const persian = read("docs/fa/configuration.md");
    const source = ["../core/src/config.ts", "../core/src/http.ts", "../core/src/tenant.ts"].map(read).join("\n");
    const vars = new Set([...source.matchAll(/PARSPACK_[A-Z_]+/g)].map((m) => m[0]).filter((v) => !v.endsWith("_")));
    for (const v of vars) {
      expect(configuration, `docs/en/configuration.md misses ${v}`).toContain(v);
      expect(persian, `docs/fa/configuration.md misses ${v}`).toContain(v);
    }
  });

  it("carries the disclaimer in both languages and does not reference task files", () => {
    expect(read("README.md")).toMatch(/not affiliated with/i);
    expect(read("README.fa.md")).toContain("غیررسمی");
    for (const file of ["README.md", "README.fa.md", "../../CONTRIBUTING.md", "../../README.md"]) {
      expect(read(file), file).not.toMatch(/TASK\d?\.md/);
    }
  });
});
