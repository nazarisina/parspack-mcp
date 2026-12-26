/** Everything the CLI touches outside itself (same shape as the parspack CLI's Io), so tests run it in-process. */
import { homedir } from "node:os";
import type { Env, FetchLike, SleepLike } from "@parspack/core";

export interface OutStream {
  write(chunk: string): unknown;
  isTTY?: boolean;
  columns?: number;
}

export interface Io {
  stdout: OutStream;
  stderr: OutStream;
  env: Env;
  platform: NodeJS.Platform;
  homedir: string;
  cwd: string;
  fetch?: FetchLike;
  sleep?: SleepLike;
  now?: () => number;
  runId?: () => string;
}

export function nodeIo(): Io {
  return {
    stdout: process.stdout,
    stderr: process.stderr,
    env: process.env,
    platform: process.platform,
    homedir: homedir(),
    cwd: process.cwd(),
  };
}
