/**
 * When to color a stream. Order (first match wins):
 *   1. --no-color            -> off
 *   2. NO_COLOR (non-empty)  -> off   (https://no-color.org)
 *   3. FORCE_COLOR           -> off for "0" / "false", on for anything else
 *                               (also empty), even when the stream is piped
 *   4. TERM=dumb             -> off
 *   5. otherwise             -> on only when the stream is a terminal
 * Each stream decides on its own: `parspack … | less` keeps colored messages
 * on the terminal's stderr and plain data on the pipe.
 */
import type { Env } from "@parspack/core";

export function colorEnabled(env: Env, stream: { isTTY?: boolean }, noColorFlag = false): boolean {
  if (noColorFlag) return false;
  if (env.NO_COLOR) return false;
  const force = env.FORCE_COLOR;
  if (force !== undefined) return !["0", "false"].includes(force.trim().toLowerCase());
  if (env.TERM === "dumb") return false;
  return Boolean(stream.isTTY);
}

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;

export const stripAnsi = (text: string): string => text.replace(ANSI, "");
