/**
 * Generates the command reference (docs/en/commands.md, docs/fa/commands.md)
 * from the commander tree, so it always matches the CLI.
 *   tsx scripts/docs.ts          write the files
 *   tsx scripts/docs.ts --check  fail when they are out of date (CI)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Command, Option } from "commander";
import type { CliContext } from "../src/commands/common.js";
import { buildProgram } from "../src/program.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

type Lang = "en" | "fa";

const TEXT = {
  en: {
    title: "Command reference",
    generated: "Generated from the CLI itself by `npm run docs -w parspack-cli`; do not edit by hand.",
    global: "Global options",
    globalNote: "These options work with every command, before or after the command name.",
    contents: "Commands",
    usage: "Usage",
    options: "Options",
    examples: "Examples",
    exit: "Exit codes",
    exitRows: [
      ["0", "success"],
      ["1", "API or network error"],
      ["2", "usage error (bad arguments, unknown or ambiguous name)"],
      ["3", "blocked by a safety rule (deny list, read-only, missing confirmation)"],
      ["4", "authentication (no token, 401, 403)"],
    ],
    code: "Code",
    meaning: "Meaning",
  },
  fa: {
    title: "مرجع فرمان‌ها",
    generated: "این صفحه با `npm run docs -w parspack-cli` از خود CLI ساخته می‌شود؛ آن را دستی ویرایش نکنید. توضیح فرمان‌ها به انگلیسی و همان متن `--help` است.",
    global: "گزینه‌های سراسری",
    globalNote: "این گزینه‌ها با همهٔ فرمان‌ها کار می‌کنند، قبل یا بعد از نام فرمان.",
    contents: "فرمان‌ها",
    usage: "نحوهٔ استفاده",
    options: "گزینه‌ها",
    examples: "نمونه‌ها",
    exit: "کدهای خروج",
    exitRows: [
      ["0", "موفق"],
      ["1", "خطای API یا شبکه"],
      ["2", "خطای استفاده (آرگومان نادرست، نام ناشناخته یا مبهم)"],
      ["3", "مسدود شده توسط قاعدهٔ ایمنی (فهرست ممنوع، فقط‌خواندنی، نبود تأیید)"],
      ["4", "احراز هویت (بدون توکن، ۴۰۱، ۴۰۳)"],
    ],
    code: "کد",
    meaning: "معنی",
  },
} as const;

const visible = (cmd: Command): Command[] => cmd.commands.filter((c) => !(c as unknown as { _hidden?: boolean })._hidden);
const fullName = (cmd: Command): string => {
  const parts: string[] = [];
  for (let c: Command | null = cmd; c; c = c.parent) parts.unshift(c.name());
  return parts.join(" ");
};
const anchor = (s: string): string => s.toLowerCase().replace(/[^a-z0-9 -]/g, "").trim().replace(/\s+/g, "-");
const args = (cmd: Command): string => cmd.registeredArguments.map((a) => (a.required ? `<${a.name()}${a.variadic ? "..." : ""}>` : `[${a.name()}${a.variadic ? "..." : ""}]`)).join(" ");
const esc = (s: string): string => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

function optionRow(o: Option): string {
  const extra: string[] = [];
  if (o.argChoices) extra.push(`one of: ${o.argChoices.map((c) => `\`${c}\``).join(", ")}`);
  if (o.defaultValue !== undefined && !(Array.isArray(o.defaultValue) && o.defaultValue.length === 0) && typeof o.defaultValue !== "boolean") {
    extra.push(`default: \`${String(o.defaultValue)}\``);
  }
  if (o.mandatory) extra.push("required");
  return `| \`${esc(o.flags)}\` | ${esc(o.description)}${extra.length ? ` (${extra.join("; ")})` : ""} |`;
}

function leaves(cmd: Command): Command[] {
  const children = visible(cmd);
  return children.length === 0 ? [cmd] : children.flatMap(leaves);
}

export function generate(lang: Lang): string {
  const t = TEXT[lang];
  const cli: CliContext = { io: { stdout: { write: () => true }, stderr: { write: () => true } } as never, examples: new Map() };
  const program = buildProgram(cli);
  const out: string[] = [];
  if (lang === "fa") out.push('<div dir="rtl">', "");
  out.push(`# ${t.title}`, "", `> ${t.generated}`, "");
  out.push(`## ${t.global}`, "", t.globalNote, "", "<div dir=\"ltr\">", "", "| Option | Description |", "| --- | --- |");
  for (const o of program.options) out.push(optionRow(o));
  out.push("", "</div>", "");
  out.push(`## ${t.exit}`, "", `| ${t.code} | ${t.meaning} |`, "| --- | --- |", ...t.exitRows.map(([c, m]) => `| ${c} | ${m} |`), "");
  out.push(`## ${t.contents}`, "");
  for (const top of visible(program)) {
    const subs = leaves(top);
    if (subs.length === 1 && subs[0] === top) out.push(`- [\`${fullName(top)}\`](#${anchor(fullName(top))}): ${top.description()}`);
    else out.push(`- \`${fullName(top)}\`: ${top.description()}`, ...subs.map((s) => `  - [\`${fullName(s)}\`](#${anchor(fullName(s))})`));
  }
  out.push("");
  if (lang === "fa") out.push("</div>", "");
  for (const top of visible(program)) {
    for (const cmd of leaves(top)) {
      out.push(`### ${fullName(cmd)}`, "");
      if (lang === "fa") out.push('<div dir="ltr">', "");
      out.push(cmd.description(), "", "```text", `${fullName(cmd)} ${args(cmd)}${cmd.options.length ? " [options]" : ""}`.replace(/\s+/g, " ").trim(), "```", "");
      if (cmd.options.length > 0) {
        out.push(`**${t.options}**`, "", "| Option | Description |", "| --- | --- |", ...cmd.options.map(optionRow), "");
      }
      const examples = cli.examples.get(cmd);
      if (examples && examples.length > 0) out.push(`**${t.examples}**`, "", "```sh", ...examples, "```", "");
      if (lang === "fa") out.push("</div>", "");
    }
  }
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

function main(): void {
  const check = process.argv.includes("--check");
  const stale: string[] = [];
  for (const lang of ["en", "fa"] as const) {
    const file = join(root, "docs", lang, "commands.md");
    const text = generate(lang);
    const current = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : undefined;
    if (current === text) continue;
    if (check) stale.push(file);
    else {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      console.log(`wrote ${file}`);
    }
  }
  if (stale.length > 0) {
    console.error(`Out of date: ${stale.join(", ")}\nRun: npm run docs -w parspack-cli`);
    process.exit(1);
  }
  if (check) console.log("CLI docs are up to date.");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/docs.ts")) main();
