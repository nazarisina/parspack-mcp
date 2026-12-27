/** TASK5 §3: FORCE_COLOR with the same semantics as parspack-cli (NO_COLOR and --no-color win). */
import { describe, expect, it } from "vitest";
import { resolveOptions, runCli } from "../../src/cli/main.js";
import { parseFlags } from "../../src/cli/args.js";
import { captureIo } from "../helpers/io.js";

const ANSI = /\x1b\[[0-9;]*m/;

describe("parspack-audit colours", () => {
  it.each([
    [{}, false, false],
    [{}, true, true],
    [{ FORCE_COLOR: "1" }, false, true],
    [{ FORCE_COLOR: "" }, false, true],
    [{ FORCE_COLOR: "0" }, true, false],
    [{ FORCE_COLOR: "false" }, true, false],
    [{ NO_COLOR: "1", FORCE_COLOR: "1" }, false, false],
    [{ NO_COLOR: "1" }, true, false],
    [{ TERM: "dumb" }, true, false],
    [{ TERM: "dumb", FORCE_COLOR: "1" }, false, true],
  ] as const)("%j tty=%s -> colour %s", (env, tty, expected) => {
    const io = captureIo({ env: { ...env }, tty });
    expect(resolveOptions(parseFlags(["--demo", "--no-config"]), io, Date.now()).output.render.color).toBe(expected);
  });

  it("--no-color wins over FORCE_COLOR", () => {
    const io = captureIo({ env: { FORCE_COLOR: "1" } });
    expect(resolveOptions(parseFlags(["--demo", "--no-config", "--no-color"]), io, Date.now()).output.render.color).toBe(false);
  });

  it("FORCE_COLOR=1 colours the terminal report on a pipe; files never get colour", async () => {
    const forced = captureIo({ env: { FORCE_COLOR: "1" } });
    expect(await runCli(["--demo", "--no-config", "-f", "terminal"], forced)).toBe(0);
    expect(forced.stdout.text).toMatch(ANSI);
    const plain = captureIo({ env: { FORCE_COLOR: "1", NO_COLOR: "1" } });
    await runCli(["--demo", "--no-config", "-f", "terminal"], plain);
    expect(plain.stdout.text).not.toMatch(ANSI);
  });
});
