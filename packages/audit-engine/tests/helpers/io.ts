/** In-process Io with capture streams, a fake clock and a fixed run id (the Io pattern of the CLI tests). */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Env, FetchLike } from "@parspack/core";
import type { Io } from "../../src/cli/io.js";
import { SCENARIO_NOW } from "./account.js";
import { RUN_ID, fakeClock } from "./audit.js";

export class Capture {
  text = "";
  constructor(
    public isTTY = false,
    public columns = 100,
  ) {}
  write(chunk: string): boolean {
    this.text += chunk;
    return true;
  }
}

export type CaptureIo = Io & { stdout: Capture; stderr: Capture };

export function captureIo(o: { env?: Env; cwd?: string; fetch?: FetchLike; tty?: boolean; now?: number } = {}): CaptureIo {
  const home = mkdtempSync(join(tmpdir(), "audit-home-"));
  const clock = fakeClock(o.now ?? SCENARIO_NOW);
  return {
    stdout: new Capture(o.tty ?? false),
    stderr: new Capture(o.tty ?? false),
    env: { PARSPACK_CONFIG_DIR: join(home, ".config", "parspack"), ...(o.env ?? {}) },
    platform: "linux",
    homedir: home,
    cwd: o.cwd ?? home,
    ...(o.fetch ? { fetch: o.fetch } : {}),
    sleep: clock.sleep,
    now: clock.now,
    runId: () => RUN_ID,
  };
}
