/**
 * Section 12.6: snapshots of all six reporters on the demo inventory (fixed
 * clock and run id), an empty account and an account with no findings; HTML
 * and Markdown in both languages; plus structural checks per format.
 */
import { describe, expect, it } from "vitest";
import { demoInventory } from "../../src/demo/inventory.js";
import { parseInventory, serializeInventory } from "../../src/inventory/serialize.js";
import { render } from "../../src/report/index.js";
import { REPORT_JSON_SCHEMA, validateSchema } from "../../src/report/schema.js";
import { stripAnsi } from "../../src/report/terminal.js";
import { FA_RULES } from "../../src/report/i18n/fa.js";
import { runAudit } from "../../src/run.js";
import type { Format, Inventory, RenderOptions, Report } from "../../src/types.js";
import { RUN_ID, options } from "../helpers/audit.js";
import { NOW, day, dns, domain, firewall, inventoryOf, ok, order, reservedIp, rule, sshKey, vm, zone } from "../helpers/resources.js";

const OPTS: RenderOptions = { lang: "en", color: false, width: 100, maxFindings: 0, minSeverity: "info", sarifAnchor: ".parspack-audit.yml", failOn: "none" };

const reportOf = (inventory: Inventory, label: string | null, over: Parameters<typeof options>[0] = {}): Promise<Report> =>
  runAudit({}, options({ source: { kind: "inventory", inventory }, label, ...over }), { now: () => NOW, runId: () => RUN_ID });

const DEMO_TEXT = serializeInventory(demoInventory(NOW));

/** A small account on which every rule passes. */
const CLEAN = inventoryOf([
  vm("web-1", { id: "vm-web-1" }),
  firewall("fw", { inbound: [rule("tcp", [[443, 443]]), rule("tcp", [[22, 22]], ["198.51.100.0/24"])] }),
  sshKey("deploy", { keyType: "ssh-ed25519", fingerprint: "SHA256:abc" }),
  reservedIp("203.0.113.10"),
  zone("example.com"),
  dns("example.com", "@", "A", ["203.0.113.10"], { proxy: "cdn-smart-caching" }),
  order("example.com", { expiresAt: day(200) }),
  domain("example.com", { details: ok({ locked: true, cdnNameservers: [], hostNameservers: [] }) }),
]);

const EMPTY = inventoryOf([]);

const VARIANTS: Array<{ format: Format; lang: "en" | "fa"; file: string }> = [
  { format: "terminal", lang: "en", file: "terminal.txt" },
  { format: "json", lang: "en", file: "json.json" },
  { format: "markdown", lang: "en", file: "markdown.en.md" },
  { format: "markdown", lang: "fa", file: "markdown.fa.md" },
  { format: "html", lang: "en", file: "html.en.html" },
  { format: "html", lang: "fa", file: "html.fa.html" },
  { format: "sarif", lang: "en", file: "sarif.sarif" },
  { format: "junit", lang: "en", file: "junit.xml" },
];

describe("the demo inventory fixture", () => {
  it("tests/fixtures/inventory/demo.json is the serialized demo inventory", async () => {
    await expect(DEMO_TEXT).toMatchFileSnapshot("../fixtures/inventory/demo.json");
    expect(parseInventory(DEMO_TEXT)).toEqual(demoInventory(NOW));
  });
});

describe.each([
  ["demo", () => reportOf(parseInventory(DEMO_TEXT), "demo-agency")],
  ["empty", () => reportOf(EMPTY, null)],
  ["clean", () => reportOf(CLEAN, "clean-account")],
] as const)("reporters on the %s account", (name, make) => {
  it.each(VARIANTS)("$file", async ({ format, lang, file }) => {
    const report = await make();
    const text = render(format, report, { ...OPTS, lang });
    expect(render(format, await make(), { ...OPTS, lang })).toBe(text);
    await expect(text).toMatchFileSnapshot(`../snapshots/${name}/${file}`);
  });

  it("JSON validates against the schema and round-trips", async () => {
    const report = await make();
    const parsed = JSON.parse(render("json", report, OPTS));
    expect(validateSchema(parsed)).toEqual([]);
    expect(parsed).toEqual(JSON.parse(JSON.stringify(report)));
    expect(parsed.schemaVersion).toBe("1.0");
  });
});

describe("report content", () => {
  it("the demo has the expected spread; the clean account has none; the empty account has no score", async () => {
    const demo = await reportOf(parseInventory(DEMO_TEXT), "demo-agency");
    expect(demo.summary.findings).toMatchObject({ critical: 1, high: 7 });
    expect(demo.summary.grade).toBe("D");
    expect(demo.findings.map((f) => f.ruleId)).toEqual(expect.arrayContaining(["SSL-004", "CDN-010", "CDN-009", "CDN-014", "CDN-015", "CDN-005", "SRV-008"]));
    const clean = await reportOf(CLEAN, null);
    expect(clean.findings).toEqual([]);
    expect(clean.summary).toMatchObject({ grade: "A", score: 100 });
    const empty = await reportOf(EMPTY, null);
    expect(empty.summary).toMatchObject({ grade: "N/A", score: null, resources: 0 });
  });

  it("the schema validator catches violations", () => {
    expect(validateSchema({})).not.toEqual([]);
    expect(validateSchema({ schemaVersion: "2.0" }, REPORT_JSON_SCHEMA).some((e) => e.includes("schemaVersion"))).toBe(true);
  });
});

describe("SARIF", () => {
  it("has the required structure", async () => {
    const report = await reportOf(parseInventory(DEMO_TEXT), "demo-agency");
    const sarif = JSON.parse(render("sarif", report, OPTS));
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.$schema).toMatch(/sarif-2\.1\.0/);
    const run = sarif.runs[0];
    const rules = run.tool.driver.rules as Array<{ id: string; name: string; helpUri: string; defaultConfiguration: { level: string }; properties: { "security-severity": string } }>;
    expect(run.tool.driver.name).toBe("parspack-auditor");
    expect(rules.length).toBe(report.rules.length);
    for (const r of rules) {
      expect(r.name).toMatch(/^[A-Z][A-Za-z0-9]*$/);
      expect(r.helpUri).toMatch(/docs\/en\/rules\.md#[a-z0-9-]+$/);
      expect(Number(r.properties["security-severity"])).toBeGreaterThanOrEqual(0);
    }
    expect(run.results.length).toBe(report.findings.length);
    for (const res of run.results) {
      expect(rules[res.ruleIndex]!.id).toBe(res.ruleId);
      expect(res.locations[0].physicalLocation.artifactLocation.uri).toBe(".parspack-audit.yml");
      expect(res.partialFingerprints).toBeDefined();
      expect(Object.values(res.partialFingerprints)[0]).toMatch(/^[0-9a-f]{20}$/);
      expect(["error", "warning", "note"]).toContain(res.level);
    }
  });
});

/** A small XML well-formedness checker: balanced tags, escaped text and attributes. */
function checkXml(xml: string): Array<{ name: string; attrs: Record<string, string> }> {
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/, "");
  const stack: string[] = [];
  const elements: Array<{ name: string; attrs: Record<string, string> }> = [];
  const re = /<(\/?)([A-Za-z_][\w.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|<!\[CDATA\[[\s\S]*?\]\]>/g;
  let last = 0;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    const text = body.slice(last, m.index);
    expect(text, `unescaped text near ${m.index}`).not.toMatch(/[<>]|&(?!(amp|lt|gt|quot|apos|#\d+);)/);
    last = re.lastIndex;
    if (m[0].startsWith("<![CDATA[")) continue;
    const [, close, name, attrText, selfClose] = m;
    if (close) {
      expect(stack.pop(), `closing ${name}`).toBe(name);
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of attrText!.matchAll(/([\w:.-]+)="([^"]*)"/g)) {
      expect(a[2], `attribute ${a[1]}`).not.toMatch(/&(?!(amp|lt|gt|quot|apos|#\d+);)/);
      attrs[a[1]!] = a[2]!;
    }
    elements.push({ name: name!, attrs });
    if (!selfClose) stack.push(name!);
  }
  expect(body.slice(last).trim()).toBe("");
  expect(stack).toEqual([]);
  return elements;
}

describe("JUnit", () => {
  it("is well-formed XML whose counts match the elements", async () => {
    const report = await reportOf(parseInventory(DEMO_TEXT), "demo-agency");
    for (const failOn of ["none", "high"] as const) {
      const els = checkXml(render("junit", report, { ...OPTS, failOn }));
      const suites = els.filter((e) => e.name === "testsuite");
      expect(suites.length).toBeGreaterThan(0);
      let cases = 0;
      let failures = 0;
      for (const s of suites) {
        cases += Number(s.attrs.tests);
        failures += Number(s.attrs.failures);
      }
      expect(els.filter((e) => e.name === "testcase")).toHaveLength(cases);
      expect(els.filter((e) => e.name === "failure")).toHaveLength(failures);
      const root = els.find((e) => e.name === "testsuites")!;
      expect(Number(root.attrs.tests)).toBe(cases);
      expect(Number(root.attrs.failures)).toBe(failures);
    }
  });
});

describe("HTML", () => {
  const PAYLOAD_NAME = "<script>alert(1)</script>";
  const PAYLOAD_IP = `"><img src=x onerror=alert(1)>`;

  it("is self-contained under a strict CSP", async () => {
    const report = await reportOf(parseInventory(DEMO_TEXT), "demo-agency");
    for (const lang of ["en", "fa"] as const) {
      const html = render("html", report, { ...OPTS, lang });
      expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:">`);
      expect(html).not.toMatch(/\bsrc\s*=\s*["']?https?:/i);
      expect(html).not.toMatch(/<link[^>]+href\s*=\s*["']?https?:/i);
      expect(html).not.toMatch(/url\(\s*["']?https?:/i);
      expect(html).not.toMatch(/@import/);
      expect(html).toMatch(new RegExp(`<html lang="${lang}" dir="${lang === "fa" ? "rtl" : "ltr"}" data-lang="${lang}">`));
      const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
      expect(script.split("\n").length).toBeLessThan(60);
    }
  });

  it("renders both languages for every rule shown", async () => {
    const report = await reportOf(parseInventory(DEMO_TEXT), "demo-agency");
    const html = render("html", report, OPTS);
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    for (const id of new Set(report.findings.map((f) => f.ruleId))) {
      const en = report.findings.find((f) => f.ruleId === id)!.title;
      expect(html, id).toContain(`<span lang="en">${esc(en)}</span><span lang="fa">${esc(FA_RULES[id]!.title)}</span>`);
    }
  });

  it("escapes attacker-influenced values", async () => {
    const inv = inventoryOf([{ ...reservedIp(PAYLOAD_IP, { vmId: null }), name: PAYLOAD_NAME }]);
    const report = await reportOf(inv, `${PAYLOAD_NAME} label`);
    expect(report.findings[0]!.message).toContain(PAYLOAD_IP);
    for (const lang of ["en", "fa"] as const) {
      const html = render("html", report, { ...OPTS, lang });
      expect(html).not.toContain(PAYLOAD_NAME);
      expect(html).not.toContain("<img");
      expect(html).not.toMatch(/onerror=alert\(1\)>/);
      expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
      expect(html).toContain("&quot;&gt;&lt;img src=x onerror=alert(1)&gt;");
    }
    const xml = render("junit", report, { ...OPTS, failOn: "low" });
    checkXml(xml);
    expect(xml).not.toContain(PAYLOAD_NAME);
  });
});

describe("terminal", () => {
  it("has no ANSI codes without color and fits the width", async () => {
    const report = await reportOf(parseInventory(DEMO_TEXT), "demo-agency");
    for (const width of [60, 80, 120]) {
      const text = render("terminal", report, { ...OPTS, width });
      expect(text).not.toMatch(/\x1b\[/);
      for (const line of text.split("\n")) expect(line.length, line).toBeLessThanOrEqual(width);
    }
    const colored = render("terminal", report, { ...OPTS, color: true });
    expect(colored).toMatch(/\x1b\[/);
    expect(stripAnsi(colored)).toBe(render("terminal", report, OPTS));
  });

  it("quiet prints the grade, counts and exit line only", async () => {
    const report = await reportOf(parseInventory(DEMO_TEXT), "demo-agency");
    const text = render("terminal", report, { ...OPTS, quiet: true, exitLine: "Exit 10: 8 findings at or above --fail-on high." });
    expect(text.trim().split("\n").length).toBeLessThanOrEqual(4);
    expect(text).toMatch(/Grade\s+D/);
    expect(text).toContain("Exit 10: 8 findings");
  });

  it("--min-severity and --max-findings limit what is shown", async () => {
    const report = await reportOf(parseInventory(DEMO_TEXT), "demo-agency");
    const high = render("terminal", report, { ...OPTS, minSeverity: "high" });
    expect(high).not.toMatch(/^MEDIUM/m);
    expect(high).toMatch(/^HIGH/m);
    const one = render("terminal", report, { ...OPTS, maxFindings: 1 });
    expect(one).toMatch(/more/);
  });
});
