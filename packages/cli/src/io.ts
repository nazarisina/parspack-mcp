import { homedir } from "node:os";
import type { Env, FetchLike, SleepLike } from "@parspack/core";

export interface OutStream {
  write(chunk: string): unknown;
  isTTY?: boolean;
  columns?: number;
}

export interface InStream extends NodeJS.EventEmitter {
  isTTY?: boolean;
  setRawMode?(mode: boolean): unknown;
  setEncoding?(encoding: BufferEncoding): unknown;
  resume(): unknown;
  pause(): unknown;
}

/**
 * Everything the CLI touches outside itself, so tests can run it in-process
 * with a mocked fetch, fake TTYs and a temporary config directory.
 */
export interface Io {
  stdout: OutStream;
  stderr: OutStream;
  stdin: InStream;
  env: Env;
  platform: NodeJS.Platform;
  homedir: string;
  fetch?: FetchLike;
  sleep?: SleepLike;
  now?: () => number;
}

export function nodeIo(): Io {
  return {
    stdout: process.stdout,
    stderr: process.stderr,
    stdin: process.stdin as unknown as InStream,
    env: process.env,
    platform: process.platform,
    homedir: homedir(),
  };
}
