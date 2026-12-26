/**
 * HTML reporter (section 9.4): one self-contained file, bilingual (English and
 * Persian siblings, CSS hides the inactive one), RTL with logical CSS
 * properties, no external requests, strict CSP, every dynamic string escaped.
 */
import { PRODUCTS } from "@parspack/core";
import { CATEGORIES, SEVERITIES, atLeast, type Finding, type RenderOptions, type Report, type Score, type SuppressedFinding } from "../types.js";
import { EN, FA, ruleText } from "./i18n/index.js";

/** The one escaping function for every dynamic string (& < > " '). */
export function esc(text: unknown): string {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:";

/** English and Persian siblings; CSS shows one. */
const bi = (en: string, fa: string, tag = "span"): string => `<${tag} lang="en">${esc(en)}</${tag}><${tag} lang="fa">${esc(fa)}</${tag}>`;
const ltr = (text: unknown): string => `<bdi dir="ltr">${esc(text)}</bdi>`;
const codeLtr = (text: unknown, id?: string): string => `<code dir="ltr"${id ? ` id="${esc(id)}"` : ""}>${esc(text)}</code>`;

const CSS = `
:root{--bg:#f6f7f9;--card:#fff;--text:#1d2433;--muted:#5b6475;--line:#d9dde5;--critical:#9b1c1c;--high:#b42318;--medium:#8a4b00;--low:#175cd3;--info:#475467;--ok:#067647}
*{box-sizing:border-box}
html[data-lang="en"] [lang="fa"],html[data-lang="fa"] [lang="en"]{display:none}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.55 Vazirmatn,"Segoe UI",Tahoma,system-ui,sans-serif}
main{max-width:1100px;margin-inline:auto;padding-block:24px;padding-inline:16px}
header.top{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;margin-block-end:16px}
h1{font-size:22px;margin:0}h2{font-size:18px;margin-block:28px 10px}h3{font-size:16px;margin-block:18px 8px}
.meta{color:var(--muted);font-size:13px}
.badge{display:inline-block;min-width:56px;padding-block:6px;padding-inline:12px;border-radius:8px;color:#fff;font-size:26px;font-weight:700;text-align:center}
.g-A,.g-B{background:var(--ok)}.g-C{background:var(--medium)}.g-D,.g-F{background:var(--critical)}.g-NA{background:var(--info)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px}
.bar{height:8px;background:#e7eaf0;border-radius:4px;overflow:hidden;margin-block-start:6px}.bar>i{display:block;height:100%;background:var(--low)}
.num{font-size:20px;font-weight:700}
.filters{display:flex;flex-wrap:wrap;gap:6px;margin-block:12px}
button{font:inherit;border:1px solid var(--line);background:var(--card);border-radius:6px;padding-block:4px;padding-inline:10px;cursor:pointer;color:var(--text)}
button.active{border-color:var(--text);font-weight:700}
.finding{background:var(--card);border:1px solid var(--line);border-inline-start:5px solid var(--info);border-radius:8px;padding:12px;margin-block-end:10px;break-inside:avoid}
.finding.sev-critical{border-inline-start-color:var(--critical)}.finding.sev-high{border-inline-start-color:var(--high)}.finding.sev-medium{border-inline-start-color:var(--medium)}.finding.sev-low{border-inline-start-color:var(--low)}
.sev{display:inline-block;color:#fff;border-radius:4px;padding-inline:6px;font-size:12px;font-weight:700}
.sev-critical .sev,.sev.critical{background:var(--critical)}.sev-high .sev,.sev.high{background:var(--high)}.sev-medium .sev,.sev.medium{background:var(--medium)}.sev-low .sev,.sev.low{background:var(--low)}.sev-info .sev,.sev.info{background:var(--info)}
.hidden{display:none!important}
table{border-collapse:collapse;width:100%;background:var(--card)}th,td{border:1px solid var(--line);padding-block:4px;padding-inline:8px;text-align:start;vertical-align:top}
code{font-family:ui-monospace,Consolas,monospace;font-size:13px;background:#eef1f5;border-radius:4px;padding-inline:4px;word-break:break-all}
.cmd{display:flex;gap:6px;align-items:flex-start;margin-block-start:6px}
.flag{font-size:12px;color:var(--critical);margin-inline-start:6px}
footer{margin-block-start:32px;color:var(--muted);font-size:12px}
@media print{.filters,#lang-toggle,[data-copy]{display:none!important}.finding,.card{break-inside:avoid}}
`;

const SCRIPT = `(function(){
var h=document.documentElement;
function setLang(l){h.setAttribute('data-lang',l);h.lang=l;h.dir=l==='fa'?'rtl':'ltr';try{localStorage.setItem('parspack-audit-lang',l)}catch(e){}}
try{var s=localStorage.getItem('parspack-audit-lang');if(s==='en'||s==='fa')setLang(s)}catch(e){}
document.getElementById('lang-toggle').addEventListener('click',function(){setLang(h.getAttribute('data-lang')==='fa'?'en':'fa')});
var fmt=null;try{fmt=new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn',{dateStyle:'medium',timeZone:'UTC'})}catch(e){}
document.querySelectorAll('[data-jdate]').forEach(function(el){try{if(fmt)el.textContent=fmt.format(new Date(el.getAttribute('data-jdate')))}catch(e){}});
var sev='all',prod='all';
function apply(){
document.querySelectorAll('.finding').forEach(function(f){var ok=(sev==='all'||f.getAttribute('data-sev')===sev)&&(prod==='all'||f.getAttribute('data-product')===prod);f.classList.toggle('hidden',!ok)});
document.querySelectorAll('.sev-group').forEach(function(g){g.classList.toggle('hidden',!g.querySelector('.finding:not(.hidden)'))})}
document.querySelectorAll('[data-filter]').forEach(function(b){b.addEventListener('click',function(){
var k=b.getAttribute('data-filter'),v=b.getAttribute('data-value');if(k==='sev')sev=v;else prod=v;
document.querySelectorAll('[data-filter="'+k+'"]').forEach(function(x){x.classList.toggle('active',x===b)});apply()})});
document.querySelectorAll('[data-copy]').forEach(function(b){b.addEventListener('click',function(){
var t=document.getElementById(b.getAttribute('data-copy')).textContent;
if(navigator.clipboard)navigator.clipboard.writeText(t).then(function(){b.classList.add('active')},function(){})})});
})();`;

const gradeClass = (g: string): string => `g-${g === "N/A" ? "NA" : g}`;

function scoreCard(nameEn: string, nameFa: string, s: Score | undefined, statusEn?: string, statusFa?: string): string {
  const value = s && s.score !== null && !statusEn ? s.score : null;
  return `<div class="card"><div>${bi(nameEn, nameFa)}</div><div><span class="num">${value === null ? "-" : value}</span> ${
    statusEn ? `<span class="meta">${bi(statusEn, statusFa ?? statusEn)}</span>` : `<span class="meta">${esc(s?.grade ?? "N/A")}${s?.partial ? "*" : ""}</span>`
  }</div><div class="bar"><i style="width:${value ?? 0}%"></i></div></div>`;
}

function evidenceTable(f: Finding): string {
  const rows = Object.entries(f.evidence);
  if (rows.length === 0) return "";
  return `<table class="evidence"><tbody>${rows
    .map(([k, v]) => `<tr><th>${codeLtr(k)}</th><td>${ltr(Array.isArray(v) ? v.join(", ") : v === null ? "null" : String(v))}</td></tr>`)
    .join("")}</tbody></table>`;
}

function findingCard(f: Finding, n: number): string {
  const fa = ruleText(f.ruleId, "fa", { title: f.title, remediation: f.remediation.text });
  const en = ruleText(f.ruleId, "en", { title: f.title, remediation: f.remediation.text });
  const api = f.remediation.api;
  const cmd = api
    ? `<div class="cmd">${codeLtr(api.cli, `cmd-${n}`)}<button type="button" data-copy="cmd-${n}">${bi(EN.copy, FA.copy)}</button>${
        api.destructive ? `<span class="flag">${bi(EN.destructive, FA.destructive)}</span>` : ""
      }${api.billable ? `<span class="flag">${bi(EN.billable, FA.billable)}</span>` : ""}</div>`
    : "";
  return `<article class="finding sev-${esc(f.severity)}" data-sev="${esc(f.severity)}" data-product="${esc(f.product)}">
<div><span class="sev">${bi(EN.severity[f.severity], FA.severity[f.severity])}</span> ${codeLtr(f.ruleId)} <strong>${bi(en.title, fa.title)}</strong></div>
<div class="meta">${bi(EN.resource, FA.resource)}: ${ltr(f.resource.name)} · ${codeLtr(f.resource.key)}</div>
<p>${ltr(f.message)}</p>
${evidenceTable(f)}
<div><strong>${bi(EN.remediation, FA.remediation)}:</strong> ${bi(en.remediation, fa.remediation)}</div>${cmd}
<details><summary>${bi(EN.rationale, FA.rationale)}</summary><p>${bi(en.rationale, fa.rationale)}</p>${
    f.references.length > 0 ? `<ul>${f.references.map((r) => `<li><a href="${esc(r)}" rel="noreferrer noopener">${esc(r)}</a></li>`).join("")}</ul>` : ""
  }<div class="meta">fingerprint ${codeLtr(f.fingerprint)}</div></details>
</article>`;
}

function suppressedRow(f: SuppressedFinding): string {
  return `<tr><td>${codeLtr(f.ruleId)}</td><td>${ltr(f.resource.name)}</td><td>${esc(f.suppression.type)}</td><td>${esc(f.suppression.reason)}</td><td>${ltr(f.suppression.expires)}</td><td>${esc(f.suppression.approvedBy ?? "")}</td></tr>`;
}

export function renderHtml(report: Report, opts: RenderOptions): string {
  const lang = opts.lang;
  const s = report.summary;
  const shown = report.findings.filter((f) => atLeast(f.severity, opts.minSeverity));
  const date = report.run.startedAt;
  let n = 0;

  const productCards = PRODUCTS.filter((p) => report.coverage.some((c) => c.product === p)).map((p) => {
    const cov = report.coverage.find((c) => c.product === p)!;
    const ok = cov.status === "audited" || cov.status === "partial";
    return scoreCard(EN.product_[p], FA.product_[p], report.scores.byProduct[p], ok ? undefined : EN.coverage_[cov.status], ok ? undefined : FA.coverage_[cov.status]);
  });
  const categoryCards = CATEGORIES.map((c) => scoreCard(EN.category_[c], FA.category_[c], report.scores.byCategory[c]));

  const sevButtons = [`<button type="button" class="active" data-filter="sev" data-value="all">${bi(EN.filterAll, FA.filterAll)}</button>`]
    .concat(SEVERITIES.map((x) => `<button type="button" data-filter="sev" data-value="${x}">${bi(EN.severity[x], FA.severity[x])} (${s.findings[x]})</button>`))
    .join("");
  const prodButtons = [`<button type="button" class="active" data-filter="product" data-value="all">${bi(EN.filterAll, FA.filterAll)}</button>`]
    .concat(report.run.products.map((p) => `<button type="button" data-filter="product" data-value="${esc(p)}">${bi(EN.product_[p], FA.product_[p])}</button>`))
    .join("");

  const groups = SEVERITIES.map((sev) => {
    const group = shown.filter((f) => f.severity === sev);
    if (group.length === 0) return "";
    return `<section class="sev-group"><h3><span class="sev ${sev}">${bi(EN.severity[sev], FA.severity[sev])}</span> (${group.length})</h3>\n${group.map((f) => findingCard(f, ++n)).join("\n")}</section>`;
  }).join("\n");

  const coverageRows = report.coverage
    .map(
      (c) =>
        `<tr><td>${bi(EN.product_[c.product], FA.product_[c.product])}</td><td>${bi(EN.coverage_[c.status], FA.coverage_[c.status])}${c.reason ? ` ${codeLtr(c.reason)}` : ""}</td><td>${c.resources}</td><td>${c.gaps.length}</td></tr>`,
    )
    .join("");

  const suppressedBlock =
    report.suppressed.length > 0
      ? `<h2>${bi(EN.suppressed, FA.suppressed)} (${report.suppressed.length})</h2><details><summary>${bi(EN.suppressed, FA.suppressed)}</summary><table><thead><tr><th>${bi(EN.rule, FA.rule)}</th><th>${bi(EN.resource, FA.resource)}</th><th>${bi(EN.suppressionType, FA.suppressionType)}</th><th>${bi(EN.reason, FA.reason)}</th><th>${bi(EN.expires, FA.expires)}</th><th>${bi(EN.approvedBy, FA.approvedBy)}</th></tr></thead><tbody>${report.suppressed.map(suppressedRow).join("")}</tbody></table></details>`
      : "";
  const unknown = report.notEvaluated.filter((n) => n.reason === "insufficient_data");
  const noticesBlock =
    (unknown.length > 0
      ? `<h2>${bi(EN.notEvaluated, FA.notEvaluated)}</h2><ul>${unknown.map((n) => `<li>${codeLtr(n.ruleId)} ${codeLtr(n.resource.name)}${n.detail ? ` ${ltr(n.detail)}` : ""}</li>`).join("")}</ul>`
      : "") +
    (report.notices.length > 0
      ? `<h2>${bi(EN.notices, FA.notices)}</h2><ul>${report.notices.map((x) => `<li>${codeLtr(x.code)} ${ltr(x.message)}</li>`).join("")}</ul>`
      : "");
  const label = report.run.label ? ` · ${ltr(report.run.label)}` : "";
  const scoreText = s.score === null ? "-" : `${s.score}/100`;
  const without = s.suppressed > 0 && s.scoreWithoutSuppressions !== null ? ` (${s.scoreWithoutSuppressions} ${bi(EN.withoutSuppressions, FA.withoutSuppressions)})` : "";

  return `<!doctype html>
<html lang="${lang}" dir="${lang === "fa" ? "rtl" : "ltr"}" data-lang="${lang}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${esc(EN.reportTitle)}${report.run.label ? ` · ${esc(report.run.label)}` : ""}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<header class="top">
<div><h1>${bi(EN.reportTitle, FA.reportTitle)}${label}</h1>
<div class="meta">${bi(EN.generated, FA.generated)}: <span lang="en">${ltr(date)}</span><span lang="fa"><bdi dir="ltr" data-jdate="${esc(date)}">${esc(date)}</bdi></span> · ${bi(EN.source, FA.source)}: ${bi(EN.sourceName[report.run.source], FA.sourceName[report.run.source])} · ${s.resources} ${bi(EN.resources, FA.resources)} · ${report.run.requests.total} ${bi(EN.requests, FA.requests)}</div></div>
<div><span class="badge ${gradeClass(s.grade)}" title="${esc(EN.grade)}">${esc(s.grade)}</span> <span class="num">${esc(scoreText)}</span>${without}${s.partial ? ` <span class="meta">${bi(EN.partial, FA.partial)}</span>` : ""}
<button type="button" id="lang-toggle">${bi(EN.language, FA.language)}</button></div>
</header>
<p class="meta">${bi(EN.disclaimer, FA.disclaimer)}</p>
<h2>${bi(EN.scores, FA.scores)}</h2>
<div class="cards">${productCards.join("")}</div>
<div class="cards" style="margin-block-start:10px">${categoryCards.join("")}</div>
<h2>${bi(EN.findings, FA.findings)} (${s.findings.total})</h2>
<div class="filters">${sevButtons}</div>
<div class="filters">${prodButtons}</div>
${shown.length === 0 ? `<p>${bi(EN.noFindings, FA.noFindings)}</p>` : groups}
<h2>${bi(EN.coverage, FA.coverage)}</h2>
<table><thead><tr><th>${bi(EN.product, FA.product)}</th><th>${bi(EN.status, FA.status)}</th><th>${bi(EN.resources, FA.resources)}</th><th>${bi(EN.gaps, FA.gaps)}</th></tr></thead><tbody>${coverageRows}</tbody></table>
${suppressedBlock}
${noticesBlock}
<footer>${esc(EN.toolVersion(report.tool.version))} · ${bi(EN.disclaimer, FA.disclaimer)}</footer>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
