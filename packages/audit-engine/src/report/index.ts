/** Reporters: pure functions (report, options) -> string. */
import type { Format, RenderOptions, Report } from "../types.js";
import { renderHtml } from "./html.js";
import { renderJson } from "./json.js";
import { renderJunit } from "./junit.js";
import { renderMarkdown } from "./markdown.js";
import { renderSarif } from "./sarif.js";
import { renderTerminal } from "./terminal.js";

export { renderHtml, renderJson, renderJunit, renderMarkdown, renderSarif, renderTerminal };

export const RENDERERS: Record<Format, (report: Report, opts: RenderOptions) => string> = {
  terminal: renderTerminal,
  json: renderJson,
  markdown: renderMarkdown,
  html: renderHtml,
  sarif: renderSarif,
  junit: renderJunit,
};

export const FORMAT_EXTENSIONS: Record<Format, string> = { terminal: "txt", json: "json", markdown: "md", html: "html", sarif: "sarif", junit: "xml" };

export function render(format: Format, report: Report, opts: RenderOptions): string {
  return RENDERERS[format](report, opts);
}
