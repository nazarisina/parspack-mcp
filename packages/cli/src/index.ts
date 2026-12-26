#!/usr/bin/env node
/** parspack: command-line client for the Parspack API (unofficial). */
import { nodeIo } from "./io.js";
import { run } from "./program.js";

run(process.argv.slice(2), nodeIo()).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  },
);
