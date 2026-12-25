import { loadConfig, type Config, type Env } from "../src/config.js";
import type { FetchLike } from "../src/http.js";
import { loadOperations } from "../src/operations.js";
import type { OperationDef } from "../src/types.js";

export const operations: OperationDef[] = loadOperations();

export function op(name: string): OperationDef {
  const found = operations.find((o) => o.name === name);
  if (!found) throw new Error(`No generated operation named ${name}`);
  return found;
}

export function config(env: Env = {}): Config {
  return loadConfig(env);
}

export interface RecordedCall {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  rawBody: string | undefined;
}

/** A fetch stand-in that records requests and answers with a canned response. */
export function mockFetch(
  respond: (call: RecordedCall) => Response | Promise<Response> = () => Response.json({ status: "success" }),
): { fetch: FetchLike; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const fetch: FetchLike = async (url, init) => {
    const rawBody = typeof init.body === "string" ? init.body : undefined;
    const call: RecordedCall = {
      url: new URL(url),
      method: String(init.method),
      headers: { ...(init.headers as Record<string, string>) },
      body: rawBody === undefined ? undefined : JSON.parse(rawBody),
      rawBody,
    };
    calls.push(call);
    return respond(call);
  };
  return { fetch, calls };
}
