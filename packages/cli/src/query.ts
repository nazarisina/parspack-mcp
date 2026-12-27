/**
 * --query: a small JMESPath subset for extracting fields from JSON output.
 *
 *   vms[0].name                 field access and array index (negative counts from the end)
 *   vms[*].name  /  vms[].name  projection over an array ([] also flattens one level)
 *   data.*.status               projection over an object's values
 *   vms[?status=='active'].id   filter projection (==, !=, <, <=, >, >=; 'str', "str", numbers, true/false/null)
 *   vms[*].{id: id, ip: networks.v4[0].ip_address}   multiselect hash
 *   vms | length(@)             pipes; functions length, keys, values, sort, join(', ', @), first, last
 *   "zone-name".id              quoted identifiers
 *
 * When the value is an array (what list commands print), a path may start
 * with a projection or index directly: [*].name, [].name, [0].name,
 * [?status=='active'].name. A path that starts with a field name is mapped over
 * the items, so `name` on a VM list means `[*].name` and
 * `{id: id, ip: networks.v4[0].ip_address}` builds one object per item.
 */
import { usageError } from "./errors.js";

type Node =
  | { t: "field"; name: string }
  | { t: "index"; n: number }
  | { t: "project"; kind: "array" | "flatten" | "object" }
  | { t: "filter"; left: Node[]; op: string; right: Node[] | { literal: unknown } }
  | { t: "hash"; entries: [string, Pipe][] }
  | { t: "func"; name: string; args: (Pipe | { literal: unknown })[] }
  | { t: "current" };
type Pipe = Node[][];

class Parser {
  private i = 0;
  constructor(private readonly src: string) {}

  fail(message: string): never {
    throw usageError(`Invalid --query "${this.src}": ${message} (at position ${this.i + 1}).`);
  }
  private ws(): void {
    while (/\s/.test(this.src[this.i] ?? "")) this.i++;
  }
  private peek(): string {
    this.ws();
    return this.src[this.i] ?? "";
  }
  private eat(ch: string): boolean {
    if (this.peek() === ch) {
      this.i++;
      return true;
    }
    return false;
  }
  private expect(ch: string): void {
    if (!this.eat(ch)) this.fail(`expected "${ch}"`);
  }

  parse(): Pipe {
    const pipe = this.pipe();
    if (this.peek() !== "") this.fail(`unexpected "${this.peek()}"`);
    return pipe;
  }

  private pipe(): Pipe {
    const parts: Node[][] = [this.path()];
    while (this.peek() === "|" && this.src[this.i + 1] !== "|") {
      this.i++;
      parts.push(this.path());
    }
    return parts;
  }

  private identifier(): string | undefined {
    this.ws();
    const ch = this.src[this.i];
    if (ch === '"') {
      const end = this.src.indexOf('"', this.i + 1);
      if (end < 0) this.fail("unterminated quoted identifier");
      const name = this.src.slice(this.i + 1, end);
      this.i = end + 1;
      return name;
    }
    const m = /^[A-Za-z_$@-][A-Za-z0-9_$@-]*/.exec(this.src.slice(this.i));
    if (!m) return undefined;
    this.i += m[0].length;
    return m[0];
  }

  private literal(): { literal: unknown } | undefined {
    this.ws();
    const rest = this.src.slice(this.i);
    let m: RegExpExecArray | null;
    if ((m = /^'((?:[^'\\]|\\.)*)'/.exec(rest)) || (m = /^"((?:[^"\\]|\\.)*)"/.exec(rest))) {
      this.i += m[0].length;
      return { literal: m[1]!.replace(/\\(.)/g, "$1") };
    }
    if ((m = /^`([^`]*)`/.exec(rest))) {
      this.i += m[0].length;
      try {
        return { literal: JSON.parse(m[1]!) };
      } catch {
        return { literal: m[1] };
      }
    }
    if ((m = /^-?\d+(\.\d+)?(?![A-Za-z_])/.exec(rest))) {
      this.i += m[0].length;
      return { literal: Number(m[0]) };
    }
    if ((m = /^(true|false|null)\b/.exec(rest))) {
      this.i += m[0].length;
      return { literal: m[1] === "null" ? null : m[1] === "true" };
    }
    return undefined;
  }

  /** One path: steps separated by "." or "[...]". */
  private path(): Node[] {
    const steps: Node[] = [];
    let first = true;
    for (;;) {
      const ch = this.peek();
      if (ch === "[") {
        steps.push(this.bracket());
      } else if (first || ch === ".") {
        if (!first) this.i++;
        const next = this.peek();
        if (next === "*") {
          this.i++;
          steps.push({ t: "project", kind: "object" });
        } else if (next === "{") {
          steps.push(this.hash());
        } else if (next === "[" && first) {
          steps.push(this.bracket());
        } else {
          const name = this.identifier();
          if (name === undefined) {
            if (first && steps.length === 0) this.fail("expected a field name");
            this.fail('expected a field name after "."');
          }
          if (this.peek() === "(") steps.push(this.func(name));
          else steps.push(name === "@" ? { t: "current" } : { t: "field", name });
        }
      } else {
        break;
      }
      first = false;
    }
    return steps;
  }

  private bracket(): Node {
    this.expect("[");
    if (this.eat("]")) return { t: "project", kind: "flatten" };
    if (this.eat("*")) {
      this.expect("]");
      return { t: "project", kind: "array" };
    }
    if (this.eat("?")) {
      const left = this.path();
      this.ws();
      const m = /^(==|!=|<=|>=|<|>)/.exec(this.src.slice(this.i));
      if (!m) this.fail("expected a comparison (==, !=, <, <=, >, >=)");
      this.i += m[0].length;
      const right = this.literal() ?? this.path();
      this.expect("]");
      return { t: "filter", left, op: m[0], right };
    }
    const lit = this.literal();
    if (!lit || typeof lit.literal !== "number" || !Number.isInteger(lit.literal)) this.fail("expected an index, *, ? or ]");
    this.expect("]");
    return { t: "index", n: lit.literal as number };
  }

  private hash(): Node {
    this.expect("{");
    const entries: [string, Pipe][] = [];
    do {
      const key = this.identifier();
      if (!key) this.fail("expected a key in {…}");
      this.expect(":");
      entries.push([key, [this.path()]]);
    } while (this.eat(","));
    this.expect("}");
    return { t: "hash", entries };
  }

  private func(name: string): Node {
    this.expect("(");
    const args: (Pipe | { literal: unknown })[] = [];
    if (!this.eat(")")) {
      do {
        args.push(this.literal() ?? [this.path()]);
      } while (this.eat(","));
      this.expect(")");
    }
    return { t: "func", name, args };
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function compare(a: unknown, op: string, b: unknown): boolean {
  switch (op) {
    case "==":
      return a === b || (a !== null && b !== null && typeof a !== "object" && String(a) === String(b) && typeof a === typeof b);
    case "!=":
      return !compare(a, "==", b);
    default: {
      if (typeof a !== "number" || typeof b !== "number") {
        if (typeof a === "string" && typeof b === "string") {
          return op === "<" ? a < b : op === "<=" ? a <= b : op === ">" ? a > b : a >= b;
        }
        return false;
      }
      return op === "<" ? a < b : op === "<=" ? a <= b : op === ">" ? a > b : a >= b;
    }
  }
}

function callFunc(name: string, args: unknown[], current: unknown): unknown {
  const arg = (i: number): unknown => (args.length > i ? args[i] : current);
  switch (name) {
    case "length": {
      const v = arg(0);
      return Array.isArray(v) || typeof v === "string" ? v.length : isObj(v) ? Object.keys(v).length : null;
    }
    case "keys":
      return isObj(arg(0)) ? Object.keys(arg(0) as object) : null;
    case "values":
      return isObj(arg(0)) ? Object.values(arg(0) as object) : null;
    case "sort": {
      const v = arg(0);
      return Array.isArray(v) ? [...v].sort((x, y) => (String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0)) : null;
    }
    case "join": {
      const sep = String(args[0] ?? ",");
      const v = args.length > 1 ? args[1] : current;
      return Array.isArray(v) ? v.map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x))).join(sep) : null;
    }
    case "first": {
      const v = arg(0);
      return Array.isArray(v) ? (v[0] ?? null) : null;
    }
    case "last": {
      const v = arg(0);
      return Array.isArray(v) ? (v[v.length - 1] ?? null) : null;
    }
    case "to_string": {
      const v = arg(0);
      return typeof v === "string" ? v : JSON.stringify(v);
    }
    default:
      throw usageError(`Unknown --query function "${name}". Available: length, keys, values, sort, join, first, last, to_string.`);
  }
}

function evalPipe(pipe: Pipe, value: unknown): unknown {
  let current = value;
  for (const path of pipe) current = evalSteps(path, current);
  return current;
}

function evalArg(arg: Pipe | { literal: unknown }, value: unknown): unknown {
  return Array.isArray(arg) ? evalPipe(arg, value) : arg.literal;
}

function evalSteps(steps: Node[], value: unknown): unknown {
  let current: unknown = value;
  for (let s = 0; s < steps.length; s++) {
    const node = steps[s]!;
    if (current === undefined || current === null) return null;
    switch (node.t) {
      case "current":
        break;
      case "field":
        // Own fields only: "constructor" or "__proto__" must not reach Object.prototype.
        current = isObj(current) && Object.hasOwn(current, node.name) ? (current[node.name] ?? null) : null;
        break;
      case "index":
        if (!Array.isArray(current)) return null;
        current = current[node.n < 0 ? current.length + node.n : node.n] ?? null;
        break;
      case "hash": {
        const out: Record<string, unknown> = {};
        for (const [key, pipe] of node.entries) {
          Object.defineProperty(out, key, { value: evalPipe(pipe, current) ?? null, enumerable: true, writable: true, configurable: true });
        }
        current = out;
        break;
      }
      case "func":
        current = callFunc(
          node.name,
          node.args.map((a) => evalArg(a, current)),
          current,
        );
        break;
      case "project":
      case "filter": {
        let items: unknown[];
        if (node.t === "project" && node.kind === "object") {
          if (!isObj(current)) return null;
          items = Object.values(current);
        } else {
          if (!Array.isArray(current)) return null;
          items = node.t === "project" && node.kind === "flatten" ? current.flatMap((x) => (Array.isArray(x) ? x : [x])) : current;
        }
        if (node.t === "filter") {
          items = items.filter((item) => {
            const left = evalSteps(node.left, item);
            const right = Array.isArray(node.right) ? evalSteps(node.right, item) : node.right.literal;
            return compare(left, node.op, right);
          });
        }
        const rest = steps.slice(s + 1);
        if (rest.length === 0) return items;
        return items.map((item) => evalSteps(rest, item)).filter((v) => v !== null && v !== undefined);
      }
    }
  }
  return current;
}

export function compileQuery(expression: string): (value: unknown) => unknown {
  const pipe = new Parser(expression).parse();
  // List commands print a bare array: "name" on it means "[*].name".
  const first = pipe[0];
  const overItems: Pipe | undefined = first && (first[0]?.t === "field" || first[0]?.t === "hash") ?[[{ t: "project", kind: "array" }, ...first], ...pipe.slice(1)] : undefined;
  return (value) => evalPipe(Array.isArray(value) && overItems ? overItems : pipe, value);
}

export function applyQuery(value: unknown, expression: string | undefined): unknown {
  if (!expression || !expression.trim()) return value;
  return compileQuery(expression.trim())(value);
}
