#!/usr/bin/env node
/** parspack-audit: read-only auditor for Parspack accounts (unofficial). */
import { nodeIo, runCli } from "@parspack/audit-engine";

runCli(process.argv.slice(2), nodeIo()).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  },
);
