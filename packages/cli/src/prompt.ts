/**
 * Terminal prompts on stderr (stdout stays clean for data). Hidden input
 * switches the TTY to raw mode and echoes nothing; without a TTY a line is
 * read from stdin (for `echo "$TOKEN" | parspack login --with-token`).
 */
import { CliError, EXIT } from "./errors.js";
import type { InStream, OutStream } from "./io.js";

export class PromptAborted extends CliError {
  constructor() {
    super("Aborted.", EXIT.SAFETY);
  }
}

/** Read one line. In raw mode nothing is echoed (hidden input). */
export function readLine(stdin: InStream, options: { hidden?: boolean; echo?: OutStream } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const raw = Boolean(options.hidden && stdin.isTTY && typeof stdin.setRawMode === "function");
    let buffer = "";
    const finish = (error?: Error): void => {
      stdin.removeListener("data", onData);
      stdin.removeListener("end", onEnd);
      stdin.removeListener("error", onError);
      if (raw) stdin.setRawMode?.(false);
      stdin.pause();
      if (error) reject(error);
      else resolve(buffer);
    };
    const onData = (chunk: Buffer | string): void => {
      const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      for (const ch of text) {
        if (ch === "\u0003" || ch === "\u0004") {
          // Ctrl-C / Ctrl-D
          if (raw) options.echo?.write("\n");
          finish(new PromptAborted());
          return;
        }
        if (ch === "\r" || ch === "\n") {
          if (raw) options.echo?.write("\n");
          finish();
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          buffer = buffer.slice(0, -1);
          continue;
        }
        buffer += ch;
      }
    };
    const onEnd = (): void => finish(buffer.length > 0 ? undefined : new PromptAborted());
    const onError = (error: Error): void => finish(error);
    if (raw) stdin.setRawMode?.(true);
    stdin.setEncoding?.("utf8");
    stdin.on("data", onData);
    stdin.on("end", onEnd);
    stdin.on("error", onError);
    stdin.resume();
  });
}

export async function ask(stdin: InStream, stderr: OutStream, question: string, hidden = false): Promise<string> {
  stderr.write(question);
  return (await readLine(stdin, { hidden, echo: stderr })).trim();
}

export async function confirm(stdin: InStream, stderr: OutStream, question: string): Promise<boolean> {
  const answer = (await ask(stdin, stderr, `${question} [y/N] `)).toLowerCase();
  return answer === "y" || answer === "yes";
}
