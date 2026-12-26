/** Process exit codes (documented in docs/en/scripting.md). */
export const EXIT = {
  OK: 0,
  /** The API answered with an error, or the request failed (network, timeout, not found). */
  API: 1,
  /** Bad command line: unknown command or option, missing or invalid argument, ambiguous name. */
  USAGE: 2,
  /** Blocked by a safety rule: deny list, read-only mode, destructive / billable without confirmation. */
  SAFETY: 3,
  /** No token, or the API rejected it (401 / 403). */
  AUTH: 4,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

export class CliError extends Error {
  constructor(
    message: string,
    readonly exitCode: ExitCode,
    readonly hint?: string,
    /** Extra data printed with -o json (e.g. candidates of an ambiguous name). */
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const usageError = (message: string, hint?: string): CliError => new CliError(message, EXIT.USAGE, hint);
export const safetyError = (message: string, hint?: string): CliError => new CliError(message, EXIT.SAFETY, hint);
export const authError = (message: string, hint?: string): CliError => new CliError(message, EXIT.AUTH, hint);
export const apiError = (message: string, hint?: string, details?: Record<string, unknown>): CliError =>
  new CliError(message, EXIT.API, hint, details);
