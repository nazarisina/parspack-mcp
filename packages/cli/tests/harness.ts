/** In-process test harness: run the CLI with fake streams, a temp config dir and a mocked fetch. */
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FetchLike } from "@parspack/core";
import type { InStream, Io, OutStream } from "../src/io.js";
import { run } from "../src/program.js";

export const TOKEN = "tok_secret_123456";
export const ZONE = "123e4567-e89b-12d3-a456-426614174000";

export class Capture implements OutStream {
  text = "";
  constructor(
    public isTTY = false,
    public columns = 120,
  ) {}
  write(chunk: string): boolean {
    this.text += chunk;
    return true;
  }
}

/** A stdin that answers each prompt with the next queued line. */
export class FakeStdin extends EventEmitter implements InStream {
  rawMode = false;
  constructor(
    public isTTY: boolean,
    private lines: string[] = [],
    private piped?: string,
  ) {
    super();
  }
  setRawMode(mode: boolean): this {
    this.rawMode = mode;
    return this;
  }
  setEncoding(): this {
    return this;
  }
  pause(): this {
    return this;
  }
  resume(): this {
    setImmediate(() => {
      if (this.piped !== undefined) {
        const text = this.piped;
        this.piped = undefined;
        if (text) this.emit("data", text);
        this.emit("end");
        return;
      }
      const line = this.lines.shift();
      if (line !== undefined) this.emit("data", `${line}\n`);
      else this.emit("end");
    });
    return this;
  }
}

export interface RecordedCall {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

export function mockFetch(respond: (call: RecordedCall) => Response | Promise<Response> = () => Response.json({ success: true })): {
  fetch: FetchLike;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const fetch: FetchLike = async (url, init) => {
    const raw = typeof init.body === "string" ? init.body : undefined;
    const call: RecordedCall = { url: new URL(url), method: String(init.method), headers: { ...(init.headers as Record<string, string>) }, body: raw === undefined ? undefined : JSON.parse(raw) };
    calls.push(call);
    return respond(call);
  };
  return { fetch, calls };
}

/** Route table by "METHOD /path-suffix" or "/path-suffix" (any method); the longest matching suffix wins. */
export function routes(table: Record<string, (call: RecordedCall) => unknown>): ReturnType<typeof mockFetch> {
  return mockFetch((call) => {
    let best: { len: number; handler: (call: RecordedCall) => unknown } | undefined;
    for (const [key, handler] of Object.entries(table)) {
      const m = /^(?:(GET|POST|PUT|PATCH|DELETE) )?(\/.*)$/.exec(key);
      if (!m || (m[1] && m[1] !== call.method) || !call.url.pathname.endsWith(m[2]!)) continue;
      const len = m[2]!.length + (m[1] ? 1 : 0);
      if (!best || len > best.len) best = { len, handler };
    }
    const handler = best?.handler ?? table["*"];
    if (!handler) return Response.json({ message: `no route for ${call.method} ${call.url.pathname}` }, { status: 404 });
    const out = handler(call);
    return out instanceof Response ? out : Response.json(out);
  });
}

export interface RunOptions {
  env?: Record<string, string>;
  fetch?: FetchLike;
  /** Interactive terminal answers (stdin is a TTY). */
  answers?: string[];
  /** Piped stdin content (stdin is not a TTY). */
  stdin?: string;
  tty?: boolean;
  configDir?: string;
  token?: string | null;
}

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
  json: () => any;
  configDir: string;
}

export const tempDir = (): string => mkdtempSync(join(tmpdir(), "parspack-cli-test-"));

export async function cli(argv: string[], options: RunOptions = {}): Promise<RunResult> {
  const stdout = new Capture(Boolean(options.tty));
  const stderr = new Capture(Boolean(options.tty));
  const configDir = options.configDir ?? tempDir();
  const interactive = options.answers !== undefined;
  const io: Io = {
    stdout,
    stderr,
    stdin: new FakeStdin(interactive, options.answers ?? [], interactive ? undefined : (options.stdin ?? "")),
    env: {
      PARSPACK_CONFIG_DIR: configDir,
      ...(options.token === null ? {} : { PARSPACK_API_TOKEN: options.token ?? TOKEN }),
      ...options.env,
    },
    platform: "linux",
    homedir: configDir,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    sleep: async () => {},
  };
  const code = await run(argv, io);
  // Colors are on for fake TTYs; compare plain text.
  const plain = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, "");
  return { code, stdout: plain(stdout.text), stderr: plain(stderr.text), json: () => JSON.parse(stdout.text), configDir };
}

export const vm = (id: string, name: string, ip: string, status = "active") => ({
  id,
  name,
  status,
  memory: 2048,
  vcpus: 1,
  disk: 50,
  size_slug: "g1",
  region: { slug: "tehran11", name: "Tehran" },
  image: { name: "Ubuntu 24.04" },
  networks: { v4: [{ ip_address: ip, type: "public" }], v6: [] },
});
