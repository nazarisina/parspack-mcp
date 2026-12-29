import { loadConfig, loadOperations, type Config, type Env, type FetchLike, type OperationDef } from "@parspack/core";

export const operations: OperationDef[] = loadOperations();

export function op(name: string): OperationDef {
  const found = operations.find((o) => o.name === name);
  if (!found) throw new Error(`No generated operation named ${name}`);
  return found;
}

/**
 * Config for unit tests. The tests that predate `auto` mode were written for
 * one-tool-per-operation behaviour, so full mode is the default here unless a
 * test sets PARSPACK_TOOL_MODE itself. Likewise they predate the confirmation
 * protocol (0.2.0), so PARSPACK_CONFIRM_MODE=off keeps their meaning; the
 * confirmation tests set it themselves.
 */
export function config(env: Env = {}): Config {
  return loadConfig({ PARSPACK_TOOL_MODE: "full", PARSPACK_CONFIRM_MODE: "off", ...env });
}

/** True for generated (per-operation) tool names, false for curated / meta `parspack_*` tools. */
export const isGenerated = (name: string): boolean => !name.startsWith("parspack_");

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
