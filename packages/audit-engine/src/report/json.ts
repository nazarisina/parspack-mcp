/** JSON reporter: schema 1.0, 2-space indentation, trailing newline, deterministic for a fixed clock and run id. */
import type { RenderOptions, Report } from "../types.js";

export function renderJson(report: Report, _opts?: Partial<RenderOptions>): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
