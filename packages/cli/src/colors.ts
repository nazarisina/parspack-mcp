/**
 * When to color a stream: core's colorEnabled (--no-color, NO_COLOR,
 * FORCE_COLOR, TERM=dumb, then whether the stream is a terminal), shared with
 * parspack-audit so both tools follow the same rules.
 */
export { colorEnabled } from "@parspack/core";

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;

export const stripAnsi = (text: string): string => text.replace(ANSI, "");
