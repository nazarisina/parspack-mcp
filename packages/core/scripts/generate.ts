/**
 * Build-time generator: turns every operation of specs/all-api.openapi.yaml
 * into one tool definition and writes generated/operations.json, which the
 * server loads at startup (no YAML parsing and no network access at runtime).
 *
 *   tsx scripts/generate.ts            write generated/operations.json
 *   tsx scripts/generate.ts --stats    also print per-product / per-tag counts
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import {
  ALL_OVERRIDE_NAMES,
  ARG_GATES,
  PARAM_NOTES,
  isBillable,
  isDestructive,
  isReadOnly,
} from "../src/classify.js";
import type {
  GeneratedCatalog,
  HttpMethod,
  JsonSchema,
  OperationDef,
  PaginationDef,
  ParamDef,
  ParamLocation,
  Product,
  SecurityDef,
} from "../src/types.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC_FILE = "specs/all-api.openapi.yaml";
const OUT_FILE = "generated/operations.json";

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

/** x-tagGroups name -> tool name prefix. */
export const GROUP_TO_PRODUCT: Record<string, Product> = {
  "Cloud Server": "server",
  CDN: "cdn",
  SSL: "ssl",
  Domains: "domain",
  Hosting: "hosting",
  PaaS: "paas",
};

const MAX_NAME = 64;
/** Hard ceiling for a tool description (the tests check < 600). */
const MAX_TOOL_DESCRIPTION = 590;
/** Most of the spec's prose that goes into one tool description. */
const MAX_DETAIL = 300;
const MAX_PARAM_DESCRIPTION = 240;
const MAX_ENUM_IN_DESCRIPTION = 12;

type Dict = Record<string, any>;

// ---------------------------------------------------------------- text helpers

const ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  laquo: "«",
  raquo: "»",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rarr: "→",
  larr: "←",
};

/**
 * Spec prose -> one clean line: HTML tags and entities, markdown (emphasis,
 * code, links, headings, list markers, code fences, tables) and whitespace
 * runs are removed so the model sees plain sentences.
 */
export function cleanText(input: unknown): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/```[a-z]*\n?/gi, " ")
    // `<name>` inside a code span is a placeholder, not an HTML tag.
    .replace(/`([^`\n]*)`/g, (_, code: string) => `\`${code.replace(/<([^<>]*)>/g, "{$1}")}\``)
    // A line break after a heading-like line without punctuation ends a sentence.
    .replace(/([A-Za-z0-9)])[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*(?=[A-Z])/g, "$1. ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|li|div|aside|h\d)>/gi, ". ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1") // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links
    .replace(/^\s{0,3}#{1,6}\s+(.*)$/gm, "$1:") // headings
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, " ") // table separator rows
    .replace(/\s*\|\s*/g, " ") // table cells
    .replace(/^\s*[-*+•]\s+/gm, "") // bullets
    .replace(/(\*\*|__|~~)/g, "")
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=[\s).,;:!?]|$)/g, "$1$2") // *emphasis*
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/:\s*:/g, ":")
    .replace(/([.:])(\s*[.:])+/g, "$1")
    .trim();
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[.,;:\s]+$/, "")}…`;
}

const alnum = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function snakeCase(input: string): string {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

/**
 * snake_case of the operationId. The spec's operationIds are the summary in
 * camelCase, which loses word boundaries around acronyms ("listAllVMSizes"),
 * so when the summary spells the same identifier its words are used instead
 * ("List All VM Sizes" -> list_all_vm_sizes).
 */
export function baseName(operationId: string, summary: string): string {
  const id = operationId.replace(/^[A-Za-z0-9]+_/, ""); // "PaaS_listBackups" -> "listBackups"
  if (summary && alnum(summary) === alnum(id)) {
    return summary
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toLowerCase();
  }
  return snakeCase(id);
}

function fitName(name: string): string {
  if (name.length <= MAX_NAME) return name;
  const hash = createHash("sha1").update(name).digest("hex").slice(0, 6);
  return `${name.slice(0, MAX_NAME - 7).replace(/_+$/, "")}_${hash}`;
}

// -------------------------------------------------------------- schema helpers

function resolveRef(doc: Dict, node: any, seen: Set<string> = new Set()): any {
  if (!node || typeof node !== "object" || typeof node.$ref !== "string") return node;
  const ref: string = node.$ref;
  if (!ref.startsWith("#/")) throw new Error(`Unsupported external $ref: ${ref}`);
  if (seen.has(ref)) return {}; // circular
  seen.add(ref);
  let target: any = doc;
  for (const part of ref.slice(2).split("/")) {
    target = target?.[part.replace(/~1/g, "/").replace(/~0/g, "~")];
  }
  if (target === undefined) throw new Error(`Unresolvable $ref: ${ref}`);
  return resolveRef(doc, target, seen);
}

function mapType(type: unknown): string | string[] | undefined {
  const known = new Set(["string", "integer", "number", "boolean", "object", "array"]);
  const alias: Record<string, string> = { int: "integer", bool: "boolean", float: "number", double: "number" };
  const one = (t: string): string | undefined => {
    const v = alias[t.trim()] ?? t.trim();
    return known.has(v) ? v : undefined;
  };
  const list = (Array.isArray(type) ? type : typeof type === "string" ? type.split("|") : [])
    .map((t) => (typeof t === "string" ? one(t) : undefined))
    .filter((t): t is string => Boolean(t));
  const unique = [...new Set(list)];
  if (unique.length === 0) return undefined;
  return unique.length === 1 ? unique[0] : unique;
}

function exampleSuffix(example: unknown): string {
  if (example === null || example === undefined || typeof example === "object") return "";
  const text = String(example);
  if (text.length === 0 || text.length > 60 || text === "architecto") return ""; // Scribe's faker filler
  return ` Example: ${text}`;
}

function enumSuffix(values: unknown[], description: string): string {
  // Skip when the prose already spells out the values.
  const listed = values.filter((v) => description.includes(String(v))).length;
  if (values.length > 0 && listed === values.length) return "";
  const shown = values.slice(0, MAX_ENUM_IN_DESCRIPTION).map(String);
  const more = values.length > shown.length ? `, … (${values.length} values)` : "";
  return ` One of: ${shown.join(", ")}${more}.`;
}

function defaultSuffix(value: unknown, description: string): string {
  if (value === undefined || value === null || typeof value === "object") return "";
  if (/\bdefault\b/i.test(description)) return "";
  return ` Default: ${String(value)}.`;
}

/** Reduce an OpenAPI schema to the compact JSON Schema subset sent to clients. */
function sanitizeSchema(doc: Dict, raw: any, fallback: { description?: string; example?: unknown } = {}, depth = 0): JsonSchema {
  const s = resolveRef(doc, raw) ?? {};
  const out: JsonSchema = {};
  for (const key of ["allOf", "oneOf", "anyOf"] as const) {
    if (Array.isArray(s[key]) && depth < 6) {
      const parts = s[key].map((p: any) => sanitizeSchema(doc, p, {}, depth + 1));
      if (key === "allOf") {
        for (const p of parts) {
          Object.assign(out, p, {
            properties: { ...(out.properties ?? {}), ...(p.properties ?? {}) },
            required: [...new Set([...(out.required ?? []), ...(p.required ?? [])])],
          });
        }
        if (out.properties && Object.keys(out.properties).length === 0) delete out.properties;
        if (out.required && out.required.length === 0) delete out.required;
      } else {
        out.anyOf = parts;
      }
    }
  }
  const type = mapType(s.type);
  if (type) out.type = type;

  const description = truncate(cleanText(s.description) || cleanText(fallback.description), MAX_PARAM_DESCRIPTION);
  const example = s.example ?? fallback.example;
  const hasEnum = Array.isArray(s.enum) && s.enum.length > 0;
  let text = description;
  if (text && !/[.!?…]$/.test(text) && (hasEnum || s.default !== undefined)) text += ".";
  if (hasEnum) text += enumSuffix(s.enum, description);
  text += defaultSuffix(s.default, description);
  if (!hasEnum) text += exampleSuffix(example);
  if (text.trim()) out.description = text.trim();
  if (s.default !== undefined && s.default !== null && typeof s.default !== "object") out.default = s.default;

  if (Array.isArray(s.enum) && s.enum.length > 0) out.enum = s.enum;
  if (typeof s.format === "string") out.format = s.format;
  if (typeof s.minimum === "number") out.minimum = s.minimum;
  if (typeof s.maximum === "number" && s.maximum < 1e12) out.maximum = s.maximum;

  if (out.type === "array" || s.items) {
    out.items = depth < 6 && s.items ? sanitizeSchema(doc, s.items, {}, depth + 1) : {};
  }
  if (s.properties && typeof s.properties === "object" && depth < 6) {
    out.properties = {};
    for (const [key, value] of Object.entries(s.properties)) {
      out.properties[key] = sanitizeSchema(doc, value, {}, depth + 1);
    }
    const required = (Array.isArray(s.required) ? s.required : []).filter((r: string) => r in out.properties!);
    if (required.length > 0) out.required = required;
    // Scribe renders "items.*.field" validation rules as an object with a
    // single "*" property; the real element schema is that property.
    const keys = Object.keys(out.properties);
    if (keys.length === 1 && keys[0] === "*") {
      const element = out.properties["*"]!;
      return { ...element, ...(element.description || !out.description ? {} : { description: out.description }) };
    }
  }
  if (s.additionalProperties && typeof s.additionalProperties === "object" && depth < 6) {
    out.additionalProperties = sanitizeSchema(doc, s.additionalProperties, {}, depth + 1);
  }
  return out;
}

/**
 * Scribe flattens nested body fields into keys such as `readinessProbe[command]`.
 * Fold them back into nested object schemas so the JSON body has the real shape.
 */
function foldBracketProperties(schema: JsonSchema): JsonSchema {
  if (!schema.properties) return schema;
  const properties: Record<string, JsonSchema> = {};
  const required = new Set(schema.required ?? []);
  for (const [key, value] of Object.entries(schema.properties)) {
    const match = /^([^[\]]+)((?:\[[^[\]]+\])+)$/.exec(key);
    if (!match) {
      properties[key] = { ...(properties[key] ?? {}), ...value };
      continue;
    }
    const parts = [match[1]!, ...[...match[2]!.matchAll(/\[([^[\]]+)\]/g)].map((m) => m[1]!)];
    let node = (properties[parts[0]!] ??= { type: "object" });
    for (let i = 1; i < parts.length; i++) {
      node.type = "object";
      node.properties ??= {};
      if (i === parts.length - 1) node.properties[parts[i]!] = value;
      else node = node.properties[parts[i]!] ??= { type: "object" };
    }
    required.delete(key);
  }
  const out: JsonSchema = { ...schema, properties };
  if (required.size > 0) out.required = [...required];
  else delete out.required;
  return out;
}

// ---------------------------------------------------------- rule_items override

const isDict = (v: unknown): v is Dict => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * True for the CDN rule condition shape: an array of groups, each group an
 * array of `{field, operation, value}` items. The spec documents these
 * `rule_items` fields as "array of string", but its own examples (and the
 * API) use this nested shape.
 */
export function isRuleGroups(value: unknown): value is Dict[][] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((group) => Array.isArray(group) && group.length > 0 && group.every((item) => isDict(item) && "field" in item && "operation" in item))
  );
}

export interface RuleItemVocabulary {
  fields: string[];
  operations: string[];
}

/** Every `field` / `operation` value used in a rule-group example anywhere in the spec. */
export function collectRuleItemVocabulary(doc: Dict): RuleItemVocabulary {
  const fields = new Set<string>();
  const operations = new Set<string>();
  const seen = new Set<unknown>();
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (isRuleGroups(node)) {
      for (const item of node.flat()) {
        if (typeof item.field === "string") fields.add(item.field);
        if (typeof item.operation === "string") operations.add(item.operation);
      }
    }
    for (const child of Array.isArray(node) ? node : Object.values(node)) visit(child);
  };
  visit(doc.paths);
  return { fields: [...fields].sort(), operations: [...operations].sort() };
}

/** Input schema for a rule-groups property (replaces the spec's "array of string"). */
export function ruleItemsSchema(vocabulary: RuleItemVocabulary): JsonSchema {
  const fields = vocabulary.fields.join(", ");
  const operations = vocabulary.operations.join(", ");
  return {
    type: "array",
    minItems: 1,
    description:
      "Condition groups. Outer groups are ORed, the items inside a group are ANDed; each item is {field, operation, value}. " +
      `Fields in the API examples: ${fields}. Operations: ${operations}. ` +
      'Example (visitors from country id 105): [[{"field":"country_code","operation":"equals","value":105}]].',
    items: {
      type: "array",
      minItems: 1,
      description: "One AND group: every item must match.",
      items: {
        type: "object",
        properties: {
          field: { type: "string", description: `Request attribute to test. Seen in the API examples: ${fields}.` },
          operation: {
            type: "string",
            description: `Comparison. Seen in the API examples: ${operations} (list = value is an array, from_list = match a bulklist).`,
          },
          value: {
            type: ["string", "number", "array"],
            items: { type: ["string", "number"] },
            description: "Value to compare with: a country id (number) for country_code, an array for operation list, a string (URL pattern, user agent) otherwise.",
          },
        },
        required: ["field", "operation"],
        additionalProperties: true,
      },
    },
  };
}

// ------------------------------------------------------------------ generation

function securityFor(doc: Dict, op: Dict): SecurityDef[] {
  const requirements: Dict[] = op.security ?? doc.security ?? [];
  const schemes: Dict = doc.components?.securitySchemes ?? {};
  const out: SecurityDef[] = [];
  for (const requirement of requirements) {
    for (const schemeName of Object.keys(requirement)) {
      const scheme = resolveRef(doc, schemes[schemeName]);
      if (!scheme) throw new Error(`Unknown security scheme "${schemeName}"`);
      let def: SecurityDef;
      if (scheme.type === "http" && String(scheme.scheme).toLowerCase() === "bearer") {
        def = { type: "bearer" };
      } else if (scheme.type === "apiKey" && scheme.in === "header") {
        def = { type: "apiKey", in: "header", name: String(scheme.name) };
      } else {
        throw new Error(`Unsupported security scheme "${schemeName}": ${JSON.stringify(scheme)}`);
      }
      if (!out.some((d) => JSON.stringify(d) === JSON.stringify(def))) out.push(def);
    }
  }
  return out;
}

// ------------------------------------------------------- response / pagination

const ENVELOPE_KEYS = new Set(["success", "status", "message", "code", "links", "meta", "errors", "error_code"]);

/** A small example-shaped value built from a schema, for when the spec has no example. */
function skeleton(doc: Dict, raw: any, depth = 0): unknown {
  const s = resolveRef(doc, raw) ?? {};
  if (s.example !== undefined) return s.example;
  const all = [s, ...(Array.isArray(s.allOf) ? s.allOf.map((p: any) => resolveRef(doc, p)) : [])];
  const props: Dict = Object.assign({}, ...all.map((p: Dict) => p?.properties ?? {}));
  if (Object.keys(props).length > 0 && depth < 3) {
    return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, skeleton(doc, v, depth + 1)]));
  }
  if (s.type === "array" || s.items) return depth < 3 && s.items ? [skeleton(doc, s.items, depth + 1)] : [];
  if (s.type === "object") return {};
  return null;
}

function successBody(doc: Dict, op: Dict): { found: boolean; value?: unknown } {
  const responses: Dict = op.responses ?? {};
  const code = ["200", "201", "202"].find((c) => c in responses) ?? Object.keys(responses).find((c) => /^2\d\d$/.test(c));
  if (!code) return { found: false };
  if (code === "204") return { found: true };
  const response = resolveRef(doc, responses[code]) ?? {};
  const content: Dict = response.content ?? {};
  const key = Object.keys(content).find((k) => /json/i.test(k)) ?? Object.keys(content)[0];
  if (!key) return { found: true };
  const media = content[key] ?? {};
  let value = media.example;
  if (value === undefined && media.examples) value = (resolveRef(doc, Object.values<any>(media.examples)[0]) ?? {}).value;
  const schema = resolveRef(doc, media.schema);
  if (value === undefined && schema) {
    const first = Array.isArray(schema.oneOf) ? resolveRef(doc, schema.oneOf[0]) : schema;
    value = first?.example ?? skeleton(doc, first);
  }
  return { found: true, value };
}

function looksPaginated(value: Dict): boolean {
  const meta = value.meta ?? {};
  const links = value.links ?? {};
  return Boolean(
    meta.last_page !== undefined ||
      meta.current_page !== undefined ||
      links.pages ||
      typeof links.next === "string" ||
      value.next_page_url !== undefined ||
      value.last_page !== undefined,
  );
}

const keyList = (obj: Dict, max = 5): string => {
  const keys = Object.keys(obj);
  return keys.slice(0, max).join(", ") + (keys.length > max ? ", …" : "");
};

/** A short phrase describing what a successful call returns. */
export function describeReturns(value: unknown, method: HttpMethod = "GET"): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) return "a JSON array";
  if (typeof value !== "object") return undefined;
  const obj = value as Dict;
  const data = obj.data;
  const paged = (o: Dict): string => (looksPaginated(o) ? " (paginated)" : "");
  if (Array.isArray(data)) {
    if (data.length === 0 && method !== "GET") return "a status message";
    return `a list under \`data\`${paged(obj)}`;
  }
  if (data && typeof data === "object") {
    if (Array.isArray(data.data)) return `a list under \`data.data\`${paged(data)}`;
    const keys = Object.keys(data);
    const arrays = keys.filter((k) => Array.isArray(data[k]));
    if (method === "GET" && arrays.length === 1 && keys.length <= 3) return `a list under \`data.${arrays[0]}\``;
    return keys.length > 0 ? `an object under \`data\` (${keyList(data)})` : "a status message";
  }
  const payload = Object.keys(obj).filter((k) => !ENVELOPE_KEYS.has(k));
  const arrays = payload.filter((k) => Array.isArray(obj[k]));
  if (arrays.length === 1 && payload.length === 1) return `a list under \`${arrays[0]}\`${paged(obj)}`;
  if (payload.length === 1 && obj[payload[0]!] && typeof obj[payload[0]!] === "object") {
    const inner = obj[payload[0]!] as Dict;
    return `\`${payload[0]}\` (${keyList(inner)})`;
  }
  if (payload.length === 0) return "a status message";
  return `an object (${keyList(Object.fromEntries(payload.map((k) => [k, obj[k]])))})`;
}

/**
 * Page / page-size query arguments of a list operation. A `page` query
 * parameter marks a paged list; so does a paginated response example (the
 * SSL order list documents only `per_page`, but answers with Laravel paging,
 * and unknown GET arguments are passed through as query parameters).
 */
function detectPagination(params: ParamDef[], response: unknown): PaginationDef | undefined {
  const query = params.filter((p) => p.in === "query");
  const perPage = query.find((p) => ["per_page", "perpage", "page_size", "pageSize"].includes(p.wire));
  const page = query.find((p) => p.wire === "page");
  if (page) return { page: page.name, ...(perPage ? { perPage: perPage.name } : {}) };
  const body = response && typeof response === "object" ? (response as Dict) : undefined;
  const paged = body && (looksPaginated(body) || (body.data && typeof body.data === "object" && looksPaginated(body.data)));
  if (paged && perPage) return { page: "page", perPage: perPage.name };
  return undefined;
}

function toolDescription(input: {
  op: Dict;
  method: HttpMethod;
  path: string;
  group: string;
  tag: string;
  required: string[];
  returns?: string;
  pagination?: PaginationDef;
  readOnly: boolean;
  flags: string[];
}): string {
  const { op, method, path } = input;
  const summary = cleanText(op.summary).replace(/\.$/, "") || `${method} ${path}`;
  let detail = cleanText(op.description);
  let head = summary;
  // Scribe often repeats the summary as the first sentence.
  if (alnum(detail).startsWith(alnum(summary))) {
    let consumed = 0;
    let i = 0;
    const target = alnum(summary).length;
    while (i < detail.length && consumed < target) {
      if (/[a-z0-9]/i.test(detail[i]!)) consumed++;
      i++;
    }
    const rest = detail.slice(i);
    if (/^[a-z0-9]/i.test(rest) || /^\s*[a-z]/.test(rest)) {
      // "Index access logs for a zone" / "Retrieve an action by ID": the
      // description continues the summary's sentence, so it replaces it.
      head = "";
    } else {
      detail = rest.replace(/^[\s.:,-]+/, "");
    }
  }
  const sentence = (s: string): string => s.replace(/([^.…!?])$/, "$1.");
  if (head) head = sentence(head);
  const context = input.tag === input.group ? `${input.group}.` : `${input.group} › ${input.tag}.`;
  const returns = input.returns ? `Returns ${input.returns}.` : "";
  const shown = input.required.slice(0, 6);
  const required = shown.length > 0 ? `Required: ${shown.join(", ")}${input.required.length > shown.length ? ", …" : "."}` : "";
  const p = input.pagination;
  const paging = p
    ? `Paginated (${[p.page, p.perPage].filter(Boolean).join(", ")})${input.readOnly ? "; parspack_list_all fetches every page" : ""}.`
    : "";
  const tail = `[${method} ${path}]`;

  const assemble = (parts: string[]): string => parts.filter(Boolean).join(" ");
  let optional = [returns, required, paging];
  let fixed = assemble([head, context, ...optional, ...input.flags, tail]);
  // Drop the least important parts first if a long path or summary leaves no room.
  while (fixed.length > MAX_TOOL_DESCRIPTION && optional.some(Boolean)) {
    const last = optional.map(Boolean).lastIndexOf(true);
    optional = optional.map((v, i) => (i === last ? "" : v));
    fixed = assemble([head, context, ...optional, ...input.flags, tail]);
  }
  const budget = Math.min(MAX_DETAIL, MAX_TOOL_DESCRIPTION - fixed.length - 1);
  const detailText = detail && budget >= 40 ? sentence(truncate(detail, budget)) : "";
  return assemble([head, detailText, context, ...optional, ...input.flags, tail]);
}

export function generate(specPath = resolve(ROOT, SPEC_FILE)): GeneratedCatalog {
  const doc = parse(readFileSync(specPath, "utf8"), { maxAliasCount: -1 }) as Dict;
  const ruleVocabulary = collectRuleItemVocabulary(doc);

  const tagToGroup = new Map<string, string>();
  for (const group of doc["x-tagGroups"] ?? []) {
    if (!(group.name in GROUP_TO_PRODUCT)) throw new Error(`Unknown x-tagGroups entry "${group.name}"`);
    for (const tag of group.tags) {
      // Tags are only ambiguous if two groups share one; the server URL disambiguates below.
      if (tagToGroup.has(tag) && tagToGroup.get(tag) !== group.name) {
        throw new Error(`Tag "${tag}" belongs to both "${tagToGroup.get(tag)}" and "${group.name}"`);
      }
      tagToGroup.set(tag, group.name);
    }
  }

  interface Draft {
    op: Dict;
    pathItem: Dict;
    method: HttpMethod;
    path: string;
    group: string;
    product: Product;
    tag: string;
    base: string;
  }
  const drafts: Draft[] = [];
  for (const [path, rawItem] of Object.entries<Dict>(doc.paths ?? {})) {
    const pathItem = resolveRef(doc, rawItem) as Dict;
    for (const m of METHODS) {
      const op = pathItem[m] as Dict | undefined;
      if (!op) continue;
      const tag: string | undefined = (op.tags ?? []).find((t: string) => tagToGroup.has(t));
      if (!tag) throw new Error(`${m.toUpperCase()} ${path}: no tag that belongs to an x-tagGroups entry`);
      const group = tagToGroup.get(tag)!;
      const product = GROUP_TO_PRODUCT[group]!;
      const summary = cleanText(op.summary);
      const base = op.operationId ? baseName(String(op.operationId), summary) : "";
      drafts.push({ op, pathItem, method: m.toUpperCase() as HttpMethod, path, group, product, tag, base });
    }
  }

  // Tool names: <product>_<operationId>, falling back to method + path when the
  // operationId is missing or not unique within the product.
  const baseCount = new Map<string, number>();
  for (const d of drafts) {
    const key = `${d.product}_${d.base}`;
    baseCount.set(key, (baseCount.get(key) ?? 0) + 1);
  }
  const used = new Set<string>();
  const nameOf = (d: Draft): string => {
    const ideal = `${d.product}_${d.base}`;
    let name =
      d.base && baseCount.get(ideal) === 1
        ? ideal
        : `${d.product}_${d.method.toLowerCase()}_${snakeCase(d.path.replace(/[{}]/g, ""))}`;
    name = fitName(name.replace(/[^a-z0-9_]/g, "_"));
    for (let n = 2; used.has(name); n++) name = fitName(`${name.replace(/_\d+$/, "")}_${n}`);
    used.add(name);
    return name;
  };

  const operations: OperationDef[] = drafts.map((d) => {
    const { op, pathItem, method, path } = d;
    const name = nameOf(d);

    const servers: Dict[] = op.servers ?? pathItem.servers ?? doc.servers ?? [];
    const server = String(servers[0]?.url ?? "").replace(/\/+$/, "");
    if (!/^https?:\/\//.test(server)) throw new Error(`${method} ${path}: no server URL`);

    const params: ParamDef[] = [];
    const properties: Record<string, JsonSchema> = {};
    const required: string[] = [];
    const add = (wire: string, location: ParamLocation, schema: JsonSchema, isRequired: boolean): void => {
      let argName = wire;
      if (argName in properties) argName = `${location}_${wire}`;
      for (let n = 2; argName in properties; n++) argName = `${location}_${wire}_${n}`;
      properties[argName] = schema;
      params.push({ name: argName, wire, in: location, required: isRequired });
      if (isRequired) required.push(argName);
    };

    // Operation-level parameters override path-level ones with the same name + location.
    const declared = new Map<string, Dict>();
    for (const raw of [...(pathItem.parameters ?? []), ...(op.parameters ?? [])]) {
      const p = resolveRef(doc, raw) as Dict;
      declared.set(`${p.in}:${p.name}`, p);
    }

    // Path parameters come from the template itself: the spec declares a few
    // that are not in the path, and those must not become required arguments.
    const placeholders = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!);
    for (const placeholder of placeholders) {
      const p = declared.get(`path:${placeholder}`);
      const schema = sanitizeSchema(doc, p?.schema ?? { type: "string" }, { description: p?.description, example: p?.example });
      if (!schema.type) schema.type = "string";
      add(placeholder, "path", schema, true);
    }
    for (const location of ["query", "header"] as const) {
      for (const p of declared.values()) {
        if (p.in !== location) continue;
        const schema = sanitizeSchema(doc, p.schema ?? {}, { description: p.description, example: p.example });
        add(String(p.name), location, schema, p.required === true);
      }
    }

    const mirrors: OperationDef["mirrors"] = [];
    const content: Dict = resolveRef(doc, op.requestBody)?.content ?? {};
    const jsonKey = Object.keys(content).find((k) => /json/i.test(k));
    const mediaKeys = Object.keys(content);
    if (mediaKeys.length > 0 && !jsonKey) {
      throw new Error(`${method} ${path}: request body without a JSON media type (${mediaKeys.join(", ")})`);
    }
    if (jsonKey) {
      const bodySchema = foldBracketProperties(sanitizeSchema(doc, content[jsonKey].schema ?? {}));
      const bodyRequired = new Set(bodySchema.required ?? []);
      const rawProperties: Dict = resolveRef(doc, content[jsonKey].schema)?.properties ?? {};
      for (const [key, rawProperty] of Object.entries(rawProperties)) {
        // Override: the example shows nested condition groups, the declared type says "array of string".
        if (bodySchema.properties?.[key] && isRuleGroups(resolveRef(doc, rawProperty)?.example)) {
          bodySchema.properties[key] = ruleItemsSchema(ruleVocabulary);
        }
      }
      for (const [key, schema] of Object.entries(bodySchema.properties ?? {})) {
        // Scribe repeats URL parameters as body fields ("firewall_id" next to
        // "{firewall_id}", "action_id" next to "{actionId}"). Do not expose
        // them twice; the body value is copied from the path argument.
        const twin = placeholders.find((ph) => alnum(ph) === alnum(key));
        if (twin) {
          const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
          mirrors.push({ body: key, path: twin, ...(type ? { type } : {}) });
          continue;
        }
        // fetch() cannot send a body with GET: documented GET "body" fields are query parameters.
        add(key, method === "GET" ? "query" : "body", schema, bodyRequired.has(key));
      }
    }

    for (const [arg, note] of Object.entries(PARAM_NOTES[name] ?? {})) {
      const schema = properties[arg];
      if (!schema) throw new Error(`PARAM_NOTES.${name}: no argument "${arg}"`);
      schema.description = schema.description ? `${schema.description.replace(/\.?\s*$/, ".")} ${note}` : note;
    }

    const classifyInput = { name, method, path, tag: d.tag };
    const destructive = isDestructive(classifyInput);
    const billable = isBillable(classifyInput);
    const readOnly = isReadOnly(classifyInput);
    const argGate = ARG_GATES[name];
    if (argGate) {
      const values = properties[argGate.arg]?.enum;
      const missing = [...argGate.destructive, ...argGate.billable].filter((v) => !values?.includes(v));
      if (!values || missing.length > 0) {
        throw new Error(`ARG_GATES.${name}: "${argGate.arg}" has no enum value(s) ${missing.join(", ")}`);
      }
    }

    const flags: string[] = [];
    if (op.deprecated) flags.push("DEPRECATED.");
    if (destructive) flags.push("DESTRUCTIVE.");
    if (billable) flags.push("BILLABLE (spends money).");
    if (argGate) {
      const kinds = [argGate.destructive.length > 0 ? "destructive" : "", argGate.billable.length > 0 ? "billable" : ""].filter(Boolean);
      flags.push(`Some ${argGate.arg} values are ${kinds.join(" or ")}.`);
    }
    if (!readOnly && method === "GET") flags.push("Has side effects despite GET.");

    const body = successBody(doc, op);
    const pagination = method === "GET" ? detectPagination(params, body.value) : undefined;
    const returns = body.found
      ? (describeReturns(body.value, method) ?? (body.value === undefined ? "no content" : undefined))
      : undefined;

    return {
      name,
      product: d.product,
      group: d.group,
      tag: d.tag,
      operationId: String(op.operationId ?? ""),
      method,
      path,
      server,
      summary: cleanText(op.summary) || `${method} ${path}`,
      description: toolDescription({
        op,
        method,
        path,
        group: d.group,
        tag: d.tag,
        required,
        ...(returns ? { returns } : {}),
        ...(pagination ? { pagination } : {}),
        readOnly,
        flags,
      }),
      ...(returns ? { returns } : {}),
      ...(pagination ? { pagination } : {}),
      deprecated: op.deprecated === true,
      security: securityFor(doc, op),
      params,
      mirrors,
      inputSchema: { type: "object", properties, ...(required.length > 0 ? { required } : {}) },
      readOnly,
      destructive,
      billable,
      ...(argGate ? { argGate } : {}),
    };
  });

  const names = new Set(operations.map((o) => o.name));
  const stale = ALL_OVERRIDE_NAMES.filter((n) => !names.has(n));
  if (stale.length > 0) {
    throw new Error(`src/classify.ts lists operations that are not in the spec: ${stale.join(", ")}`);
  }
  for (const o of operations) {
    if (!/^[a-z0-9_]{1,64}$/.test(o.name)) throw new Error(`Invalid tool name "${o.name}"`);
  }

  return {
    specFile: SPEC_FILE,
    specTitle: String(doc.info?.title ?? ""),
    operationCount: operations.length,
    ruleItemVocabulary: ruleVocabulary,
    operations,
  };
}

function printStats(catalog: GeneratedCatalog): void {
  const ops = catalog.operations;
  const count = (list: OperationDef[]): string =>
    `${list.length} tools, ${list.filter((o) => o.readOnly).length} read-only, ${list.filter((o) => o.destructive).length} destructive, ${list.filter((o) => o.billable).length} billable`;
  console.log(`\nTotal: ${count(ops)}`);
  for (const group of Object.keys(GROUP_TO_PRODUCT)) {
    const inGroup = ops.filter((o) => o.group === group);
    console.log(`\n${group} (${GROUP_TO_PRODUCT[group]}_*): ${count(inGroup)}`);
    const tags = new Map<string, number>();
    for (const o of inGroup) tags.set(o.tag, (tags.get(o.tag) ?? 0) + 1);
    console.log(`  ${[...tags].map(([t, n]) => `${t} (${n})`).join(", ")}`);
  }
  console.log(`\nDestructive:\n  ${ops.filter((o) => o.destructive).map((o) => `${o.name} [${o.method}]`).join("\n  ")}`);
  console.log(`\nBillable:\n  ${ops.filter((o) => o.billable).map((o) => `${o.name} [${o.method}]`).join("\n  ")}`);
  console.log(`\nNon-GET, not destructive, not billable:\n  ${ops.filter((o) => o.method !== "GET" && !o.destructive && !o.billable).map((o) => o.name).join(", ")}`);
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const catalog = generate();
  const outPath = resolve(ROOT, OUT_FILE);
  mkdirSync(dirname(outPath), { recursive: true });
  const json = JSON.stringify(catalog);
  writeFileSync(outPath, `${json}\n`);
  console.log(`Generated ${catalog.operationCount} operations -> ${OUT_FILE} (${Math.round(json.length / 1024)} kB)`);
  if (process.argv.includes("--stats")) printStats(catalog);
}
