/**
 * Output formatting: table (default on a terminal), json (default when piped),
 * yaml and raw. Tables truncate wide values to the terminal width; json and
 * yaml always carry the full values.
 */
import Table from "cli-table3";
import pc from "picocolors";
import { Document, parse as parseYaml, visit } from "yaml";
import { usageError } from "./errors.js";

export const OUTPUT_FORMATS = ["table", "json", "yaml", "raw"] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];

export type Colors = ReturnType<typeof pc.createColors>;

/** A table column: header and how to read the cell from a row. */
export interface Column {
  header: string;
  get: string | ((row: any) => unknown);
  /** Never truncate this column (ids). */
  noTruncate?: boolean;
  /** Hide the column when it is empty in every row (fields not every API version sends). */
  optional?: boolean;
}

/** True when a YAML 1.1 or 1.2 parser would not read this text back as the same string. */
function yamlAmbiguous(text: string): boolean {
  if (text === "" || text.length > 200) return false;
  for (const version of ["1.1", "1.2"] as const) {
    try {
      if (parseYaml(text, { version }) !== text) return true;
    } catch {
      return true;
    }
  }
  return false;
}

/**
 * YAML that round-trips through YAML 1.1 parsers too (PyYAML, Go yaml.v2, …):
 * strings such as "off", "yes", "n", "~", "null", "0o17" or "1e3" are quoted
 * so they are not read back as booleans, nulls or numbers.
 */
export function toYaml(data: unknown): string {
  const doc = new Document(data ?? null, { version: "1.1" });
  visit(doc, {
    Scalar(_key, node) {
      if (typeof node.value === "string" && yamlAmbiguous(node.value)) node.type = "QUOTE_DOUBLE";
    },
  });
  return doc.toString({ lineWidth: 0 }).trimEnd();
}

export interface RenderOptions {
  format: OutputFormat;
  /** Columns for a list in table mode. */
  columns?: Column[];
  colors: Colors;
  /** Terminal width; set only when stdout is a TTY (enables truncation). */
  width?: number;
  /** Text shown in table mode when the list is empty. */
  emptyText?: string;
}

export function parseFormat(value: string | undefined, isTTY: boolean): OutputFormat {
  if (!value) return isTTY ? "table" : "json";
  const v = value.trim().toLowerCase();
  if (!(OUTPUT_FORMATS as readonly string[]).includes(v)) {
    throw usageError(`Unknown output format "${value}". Use one of: ${OUTPUT_FORMATS.join(", ")}.`);
  }
  return v as OutputFormat;
}

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Read "a.b[0].c" from a value. */
export function getPath(value: unknown, path: string): unknown {
  let current: unknown = value;
  for (const part of path.split(/\.|(?=\[)/).filter(Boolean)) {
    if (current === null || current === undefined) return undefined;
    const index = /^\[(\d+)\]$/.exec(part);
    if (index) current = Array.isArray(current) ? current[Number(index[1])] : undefined;
    else current = isObj(current) ? current[part] : undefined;
  }
  return current;
}

/** One table cell as text. */
export function cellText(value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return value.map((v) => (typeof v === "object" && v !== null ? JSON.stringify(v) : cellText(v))).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function truncate(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ");
  if (max <= 1 || flat.length <= max) return flat;
  return `${flat.slice(0, max - 1)}…`;
}

/** Columns picked from the data when a command does not define any: scalar keys of the first rows. */
export function autoColumns(rows: unknown[], max = 8): Column[] {
  const keys: string[] = [];
  for (const row of rows.slice(0, 20)) {
    if (!isObj(row)) continue;
    for (const [k, v] of Object.entries(row)) {
      if (keys.includes(k)) continue;
      if (v === null || typeof v !== "object" || (Array.isArray(v) && v.every((x) => typeof x !== "object"))) keys.push(k);
    }
  }
  const preferred = ["id", "uuid", "name", "domain", "status"];
  keys.sort((a, b) => {
    const ia = preferred.indexOf(a);
    const ib = preferred.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return keys.slice(0, max).map((k) => ({ header: k.toUpperCase(), get: k }));
}

function makeTable(head: string[], colors: Colors, colWidths?: number[]): Table.Table {
  return new Table({
    head: head.map((h) => colors.bold(h)),
    style: { head: [], border: [], compact: true, "padding-left": 0, "padding-right": 2 },
    chars: {
      top: "", "top-mid": "", "top-left": "", "top-right": "",
      bottom: "", "bottom-mid": "", "bottom-left": "", "bottom-right": "",
      left: "", "left-mid": "", mid: "", "mid-mid": "",
      right: "", "right-mid": "", middle: "",
    },
    ...(colWidths ? { colWidths } : {}),
    wordWrap: false,
  });
}

/** Width budget per column when the table would exceed the terminal. */
function fitWidths(cells: string[][], columns: Column[], width: number): number[] {
  const natural = columns.map((c, i) => Math.max(c.header.length, ...cells.map((r) => r[i]!.length)));
  const padding = 2 * columns.length;
  let total = natural.reduce((a, b) => a + b, 0) + padding;
  const widths = [...natural];
  // Shrink the widest truncatable column until it fits (minimum 8 characters).
  while (total > width) {
    let widest = -1;
    for (let i = 0; i < widths.length; i++) {
      if (columns[i]!.noTruncate || widths[i]! <= 8) continue;
      if (widest < 0 || widths[i]! > widths[widest]!) widest = i;
    }
    if (widest < 0) break;
    widths[widest]!--;
    total--;
  }
  return widths;
}

export function renderTable(rows: unknown[], columns: Column[], options: Pick<RenderOptions, "colors" | "width" | "emptyText">): string {
  if (rows.length === 0) return options.emptyText ?? options.colors.dim("(no results)");
  let cells = rows.map((row) => columns.map((c) => cellText(typeof c.get === "function" ? c.get(row) : getPath(row, c.get))));
  const keep = columns.map((c, i) => !c.optional || cells.some((r) => r[i] !== ""));
  if (keep.includes(false)) {
    columns = columns.filter((_, i) => keep[i]);
    cells = cells.map((r) => r.filter((_, i) => keep[i]));
  }
  const widths = options.width ? fitWidths(cells, columns, options.width) : undefined;
  const table = makeTable(
    columns.map((c) => c.header),
    options.colors,
  );
  for (const row of cells) table.push(widths ? row.map((cell, i) => truncate(cell, widths[i]!)) : row);
  return table.toString().split("\n").map((l) => l.trimEnd()).join("\n");
}

/** A single object as a two-column key / value table. */
export function renderKeyValue(obj: Record<string, unknown>, options: Pick<RenderOptions, "colors" | "width">): string {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return options.colors.dim("(empty)");
  const keyWidth = Math.max(...entries.map(([k]) => k.length));
  const valueWidth = options.width ? Math.max(20, options.width - keyWidth - 2) : undefined;
  return entries
    .map(([k, v]) => {
      const text = cellText(v);
      return `${options.colors.bold(k.padEnd(keyWidth))}  ${valueWidth ? truncate(text, valueWidth) : text}`;
    })
    .join("\n");
}

/** Render data in the chosen format. */
export function render(data: unknown, options: RenderOptions): string {
  switch (options.format) {
    case "json":
      return JSON.stringify(data ?? null, null, 2);
    case "yaml":
      return toYaml(data);
    case "raw":
      if (typeof data === "string") return data;
      if (Array.isArray(data)) return data.map((d) => (typeof d === "string" ? d : JSON.stringify(d))).join("\n");
      return JSON.stringify(data ?? null);
    case "table": {
      if (Array.isArray(data)) {
        if (data.length > 0 && data.every((d) => d === null || typeof d !== "object")) return data.map(cellText).join("\n");
        return renderTable(data, options.columns ?? autoColumns(data), options);
      }
      if (isObj(data)) return renderKeyValue(data, options);
      return cellText(data);
    }
  }
}
