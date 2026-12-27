/**
 * Ranked keyword search over the operation catalog (compact mode).
 *
 * Each query word is matched against the words of several fields with
 * different weights (name and summary highest, then tag, path and parameter
 * names, then the description). Exact words score more than prefixes, which
 * score more than substrings; a few synonyms ("vm" ~ "server", "delete" ~
 * "destroy") score less than the word itself. Operations matching every query
 * word rank first; when none match them all, the best partial matches are
 * returned and flagged as such.
 */
import type { OperationDef } from "./types.js";

const FIELD_WEIGHTS = {
  name: 5,
  summary: 5,
  tag: 3,
  path: 2,
  params: 2,
  /** Enum values of the arguments ("reboot", "power_off", "snapshot", …). */
  values: 2,
  description: 1,
} as const;

const SYNONYM_FACTOR = 0.7;
type Field = keyof typeof FIELD_WEIGHTS;

const STOPWORDS = new Set([
  "a", "an", "the", "my", "our", "your", "of", "for", "to", "in", "on", "at", "by", "with", "and", "or",
  "me", "i", "we", "please", "how", "do", "can", "is", "are", "be", "it", "this", "that", "from", "into",
  "api", "parspack", "operation", "endpoint",
]);

/** Query word -> related words (matched at a lower score). Stemmed forms. */
const SYNONYMS: Record<string, string[]> = {
  vm: ["server", "machine", "droplet"],
  server: ["vm"],
  machine: ["vm"],
  instance: ["vm"],
  delete: ["destroy", "remove"],
  remove: ["delete", "destroy"],
  destroy: ["delete", "remove"],
  purge: ["destroy", "delete", "clear", "flush"],
  clear: ["destroy", "delete", "purge"],
  flush: ["destroy", "purge", "clear"],
  list: ["index", "all"],
  index: ["list"],
  show: ["get", "retrieve", "detail"],
  get: ["show", "retrieve"],
  retrieve: ["get", "show"],
  create: ["store", "add", "new"],
  add: ["create", "store"],
  store: ["create", "add"],
  update: ["change", "edit", "set"],
  change: ["update", "set"],
  edit: ["update", "change"],
  certificate: ["ssl", "cert"],
  cert: ["certificate", "ssl"],
  website: ["host", "site"],
  site: ["host", "website"],
  db: ["database"],
  database: ["db"],
  zone: ["service"],
  app: ["application"],
  application: ["app"],
  key: ["keys"],
  ip: ["reserved"],
  log: ["report"],
  waf: ["modsec", "firewall"],
  price: ["pricing", "cost"],
  pricing: ["price", "cost"],
  cost: ["price", "pricing"],
  invoice: ["billing"],
  restart: ["reboot"],
  reboot: ["restart"],
  env: ["environment"],
  environment: ["env"],
  wordpress: ["cms", "wp"],
  wp: ["wordpress", "cms"],
  cms: ["wordpress"],
};

/** Lowercase, split on non-alphanumerics and camelCase, light English stemming. */
export function tokenize(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]{2,})s\b/g, "$1S") // plural acronyms: "VMs" -> "VMS" (one word), not "V Ms"
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2") // "VMSizes" -> "VM Sizes"
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(stem);
}

export function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) return word.slice(0, -1);
  return word;
}

interface IndexedOperation {
  op: OperationDef;
  words: Record<Field, Set<string>>;
  text: Record<Field, string>;
}

export interface SearchFilters {
  product?: string;
  tag?: string;
  method?: string;
}

export interface SearchHit {
  op: OperationDef;
  score: number;
  /** Number of distinct query words matched. */
  matched: number;
}

export interface SearchOutcome {
  hits: SearchHit[];
  /** Query words after stopword removal (empty: the filters alone selected the operations). */
  terms: string[];
  /** True when no operation matched every query word and partial matches were returned. */
  partial: boolean;
}

export class OperationIndex {
  private readonly entries: IndexedOperation[];

  constructor(operations: readonly OperationDef[]) {
    this.entries = operations.map((op) => {
      const values = Object.values(op.inputSchema.properties)
        .flatMap((schema) => (Array.isArray(schema.enum) ? schema.enum : []))
        .filter((v): v is string => typeof v === "string");
      const fields: Record<Field, string> = {
        // Without the product prefix: the product is matched through the tag
        // field, and "server_" in every Cloud Server name would drown out the rest.
        name: op.name.slice(op.product.length + 1).replace(/_/g, " "),
        summary: op.summary,
        tag: `${op.tag} ${op.group}`,
        path: op.path.replace(/[{}]/g, " "),
        params: op.params.map((p) => p.name).join(" "),
        values: values.join(" "),
        description: op.description.replace(/\[[A-Z]+ [^\]]+\]$/, ""),
      };
      const words = {} as Record<Field, Set<string>>;
      const text = {} as Record<Field, string>;
      for (const field of Object.keys(fields) as Field[]) {
        const tokens = tokenize(fields[field]);
        words[field] = new Set(tokens);
        text[field] = tokens.join(" ");
      }
      return { op, words, text };
    });
  }

  /** Score of one query word against one operation (0 when it does not match). */
  private termScore(entry: IndexedOperation, term: string): number {
    let best = 0;
    for (const field of Object.keys(FIELD_WEIGHTS) as Field[]) {
      const weight = FIELD_WEIGHTS[field];
      let quality = 0;
      if (entry.words[field].has(term)) quality = 1;
      else if (term.length >= 3 && [...entry.words[field]].some((w) => w.startsWith(term))) quality = 0.7;
      else if (term.length >= 4 && entry.text[field].includes(term)) quality = 0.4;
      best = Math.max(best, weight * quality);
    }
    // Own keys only: a query word such as "constructor" must not hit Object.prototype.
    for (const synonym of Object.hasOwn(SYNONYMS, term) ? SYNONYMS[term]! : []) {
      for (const field of Object.keys(FIELD_WEIGHTS) as Field[]) {
        if (entry.words[field].has(synonym)) best = Math.max(best, FIELD_WEIGHTS[field] * SYNONYM_FACTOR);
      }
    }
    return best;
  }

  search(query: string, filters: SearchFilters = {}): SearchOutcome {
    const terms = [...new Set(tokenize(query).filter((t) => !STOPWORDS.has(t)))];
    const product = filters.product?.toLowerCase();
    const method = filters.method?.toUpperCase();
    const tag = filters.tag?.toLowerCase().trim();
    const phrase = tokenize(query).join(" ");

    const candidates = this.entries.filter(({ op }) => {
      if (product && op.product !== product) return false;
      if (method && op.method !== method) return false;
      if (tag && op.tag.toLowerCase() !== tag && !op.tag.toLowerCase().includes(tag)) return false;
      return true;
    });

    if (terms.length === 0) {
      return { hits: candidates.map(({ op }) => ({ op, score: 1, matched: 0 })), terms, partial: false };
    }

    const hits: SearchHit[] = [];
    for (const entry of candidates) {
      let score = 0;
      let matched = 0;
      for (const term of terms) {
        const s = this.termScore(entry, term);
        if (s > 0) {
          matched++;
          score += s;
        }
      }
      if (matched === 0) continue;
      // Bonus when the words appear together, in order, in the name or summary.
      if (terms.length > 1 && (entry.text.name.includes(phrase) || entry.text.summary.includes(phrase))) score += 3;
      // Prefer read-only operations slightly when everything else is equal (safer first step).
      if (entry.op.readOnly) score += 0.01;
      hits.push({ op: entry.op, score, matched });
    }

    const full = hits.filter((h) => h.matched === terms.length);
    const chosen = full.length > 0 ? full : hits;
    // Stable sort: spec order breaks ties.
    chosen.sort((a, b) => b.matched - a.matched || b.score - a.score);
    return { hits: chosen, terms, partial: full.length === 0 && hits.length > 0 };
  }
}
