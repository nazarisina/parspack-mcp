/**
 * Generates the rule reference (docs/en/rules.md, docs/fa/rules.md) from the
 * registry and i18n/fa.ts, and schema/report-v1.schema.json from REPORT_JSON_SCHEMA.
 *   tsx scripts/docs.ts          write the files
 *   tsx scripts/docs.ts --check  fail when they are out of date (CI)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CATEGORIES,
  FA_RULES,
  REPORT_JSON_SCHEMA,
  RULES,
  SEVERITIES,
  describeRemediation,
  type AnyRule,
  type Severity,
} from "@parspack/audit-engine";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

type Lang = "en" | "fa";

const PRODUCT_TITLE: Record<Lang, Record<string, string>> = {
  en: { server: "Cloud Server", cdn: "CDN", ssl: "SSL", domain: "Domains" },
  fa: { server: "سرور ابری", cdn: "CDN", ssl: "SSL", domain: "دامنه‌ها" },
};

const SEVERITY_TEXT: Record<Lang, Record<Severity, string>> = {
  en: { critical: "critical", high: "high", medium: "medium", low: "low", info: "info" },
  fa: { critical: "بحرانی", high: "زیاد", medium: "متوسط", low: "کم", info: "اطلاعاتی" },
};

const CATEGORY_TEXT: Record<Lang, Record<string, string>> = {
  en: Object.fromEntries(CATEGORIES.map((c) => [c, c])),
  fa: { security: "امنیت", reliability: "پایداری", cost: "هزینه", hygiene: "نظم و نگهداری" },
};

const TEXT = {
  en: {
    title: "Rule reference",
    generated: "Generated from the rule registry by `npm run docs -w parspack-auditor`; do not edit by hand.",
    intro: (n: number) =>
      `parspack-auditor 0.1 has ${n} rules. Each rule reads the inventory collected with GET requests only and never changes anything. Use \`parspack-audit --explain <id>\` for the same text in the terminal.`,
    contents: "Contents",
    severity: "Severity",
    tiered: "set per finding (see the rationale)",
    category: "Category",
    resource: "Resource",
    tags: "Tags",
    since: "Since",
    requires: "Facts read",
    rationale: "Why it matters",
    remediation: "How to fix",
    operation: "API operation",
    references: "References",
    severities: "Severities",
    severityRows: SEVERITIES,
  },
  fa: {
    title: "مرجع قاعده‌ها",
    generated:
      "این صفحه با `npm run docs -w parspack-auditor` از فهرست قاعده‌ها و `i18n/fa.ts` ساخته می‌شود؛ آن را دستی ویرایش نکنید.",
    intro: (n: number) =>
      `parspack-auditor نسخهٔ ۰٫۱ دارای ${n} قاعده است. هر قاعده فقط فهرستی را می‌خواند که با درخواست‌های GET جمع شده و هیچ چیزی را تغییر نمی‌دهد. همین متن در ترمینال با \`parspack-audit --explain <id>\` نمایش داده می‌شود.`,
    contents: "فهرست",
    severity: "شدت",
    tiered: "برای هر یافته جداگانه تعیین می‌شود",
    category: "دسته",
    resource: "منبع",
    tags: "برچسب‌ها",
    since: "از نسخهٔ",
    requires: "داده‌های خوانده‌شده",
    rationale: "چرا مهم است",
    remediation: "راه رفع",
    operation: "عملیات API",
    references: "منابع",
    severities: "شدت‌ها",
    severityRows: SEVERITIES,
  },
} as const;

/** GitHub heading anchor; equals ruleAnchor() of the SARIF reporter for "<id> <title>". */
const anchor = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replace(/ /g, "-");

const inline = (s: string): string => s.replace(/\n+/g, " ").trim();

function ruleSection(rule: AnyRule, lang: Lang): string[] {
  const t = TEXT[lang];
  const fa = FA_RULES[rule.id];
  const title = lang === "fa" && fa ? fa.title : rule.title;
  const rationale = lang === "fa" && fa ? fa.rationale : rule.rationale;
  const remediation = describeRemediation(rule);
  const fix = lang === "fa" && fa ? fa.remediation : remediation.text;
  const out: string[] = [];
  // English title in the heading keeps the anchor identical in both languages (SARIF helpUri).
  out.push(`### ${rule.id} ${rule.title}`, "");
  if (lang === "fa") out.push(`**${title}**`, "");
  const sev = rule.tiered ? `${SEVERITY_TEXT[lang][rule.severity]} (${t.tiered})` : SEVERITY_TEXT[lang][rule.severity];
  out.push(
    `| | |`,
    `| --- | --- |`,
    `| ${t.severity} | ${sev} |`,
    `| ${t.category} | ${CATEGORY_TEXT[lang][rule.category] ?? rule.category} |`,
    `| ${t.resource} | \`${rule.resourceKind}\` |`,
  );
  if (rule.tags.length > 0) out.push(`| ${t.tags} | ${rule.tags.map((x) => `\`${x}\``).join(", ")} |`);
  if (rule.requires && rule.requires.length > 0) out.push(`| ${t.requires} | ${rule.requires.map((x) => `\`${x}\``).join(", ")} |`);
  out.push(`| ${t.since} | ${rule.since} |`, "");
  out.push(`**${t.rationale}**`, "", inline(rationale), "");
  out.push(`**${t.remediation}**`, "", inline(fix), "");
  if (remediation.api) out.push(`${t.operation}: \`${remediation.api.operation}\``, "");
  if (rule.references.length > 0) {
    out.push(`**${t.references}**`, "", ...rule.references.map((r) => `- <${r}>`), "");
  }
  return out;
}

export function generateRules(lang: Lang): string {
  const t = TEXT[lang];
  const out: string[] = [];
  if (lang === "fa") out.push('<div dir="rtl">', "");
  out.push(`# ${t.title}`, "", `> ${t.generated}`, "", t.intro(RULES.length), "");
  out.push(`## ${t.contents}`, "");
  const products = [...new Set(RULES.map((r) => r.product))];
  for (const p of products) {
    out.push(`- **${PRODUCT_TITLE[lang][p] ?? p}**`);
    for (const r of RULES.filter((x) => x.product === p)) {
      const title = lang === "fa" ? FA_RULES[r.id]?.title ?? r.title : r.title;
      out.push(`  - [${r.id}](#${anchor(`${r.id} ${r.title}`)}): ${title} (${SEVERITY_TEXT[lang][r.severity]})`);
    }
  }
  out.push("");
  for (const p of products) {
    out.push(`## ${PRODUCT_TITLE[lang][p] ?? p}`, "");
    for (const r of RULES.filter((x) => x.product === p)) out.push(...ruleSection(r, lang));
  }
  if (lang === "fa") out.push("</div>", "");
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

export function generateSchema(): string {
  return `${JSON.stringify(REPORT_JSON_SCHEMA, null, 2)}\n`;
}

export function generatedFiles(): Array<{ file: string; text: string }> {
  return [
    { file: join(root, "docs", "en", "rules.md"), text: generateRules("en") },
    { file: join(root, "docs", "fa", "rules.md"), text: generateRules("fa") },
    { file: join(root, "schema", "report-v1.schema.json"), text: generateSchema() },
  ];
}

function main(): void {
  const check = process.argv.includes("--check");
  const stale: string[] = [];
  for (const { file, text } of generatedFiles()) {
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
    console.error(`Out of date: ${stale.join(", ")}\nRun: npm run docs -w parspack-auditor`);
    process.exit(1);
  }
  if (check) console.log("Auditor docs are up to date.");
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/docs.ts")) main();
