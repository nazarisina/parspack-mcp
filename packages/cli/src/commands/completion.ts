/**
 * Shell completion. The scripts call back into `parspack __complete <index> <words…>`,
 * which walks the commander tree, so completions always match the installed version.
 */
import type { Command, Option } from "commander";
import { usageError } from "../errors.js";
import { sub, type CliContext } from "./common.js";

const SHELLS = ["bash", "zsh", "fish", "powershell"] as const;

const SCRIPTS: Record<(typeof SHELLS)[number], string> = {
  bash: `# parspack bash completion. Add to ~/.bashrc:  source <(parspack completion bash)
_parspack_complete() {
  local IFS=$'\\n'
  COMPREPLY=( $(parspack __complete "$((COMP_CWORD-1))" "\${COMP_WORDS[@]:1}" 2>/dev/null) )
}
complete -o default -F _parspack_complete parspack
`,
  zsh: `#compdef parspack
# parspack zsh completion. Add to ~/.zshrc:  source <(parspack completion zsh)
_parspack() {
  local -a candidates
  candidates=("\${(@f)$(parspack __complete "$((CURRENT-2))" "\${(@)words[2,-1]}" 2>/dev/null)}")
  compadd -a candidates
}
compdef _parspack parspack
`,
  fish: `# parspack fish completion. Save as ~/.config/fish/completions/parspack.fish
function __parspack_complete
  set -l before (commandline -opc)
  set -l current (commandline -ct)
  parspack __complete (math (count $before) - 1) $before[2..-1] "$current" 2>/dev/null
end
complete -c parspack -f -a '(__parspack_complete)'
`,
  powershell: `# parspack PowerShell completion. Add to $PROFILE:  parspack completion powershell | Out-String | Invoke-Expression
Register-ArgumentCompleter -Native -CommandName parspack, parspack.exe -ScriptBlock {
  param($wordToComplete, $commandAst, $cursorPosition)
  $words = @($commandAst.CommandElements | Select-Object -Skip 1 | Where-Object { $_.Extent.StartOffset -lt $cursorPosition } | ForEach-Object { $_.ToString() })
  $index = if ($wordToComplete -eq '') { $words.Count } else { $words.Count - 1 }
  parspack __complete $index @words 2>$null |
    Where-Object { $_ -like "$wordToComplete*" } |
    ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }
}
`,
};

const visible = (cmd: Command): Command[] => cmd.commands.filter((c) => !(c as unknown as { _hidden?: boolean })._hidden);
const optionsOf = (cmd: Command): readonly Option[] => cmd.options.filter((o) => !o.hidden);

function allOptions(path: Command[]): Option[] {
  return path.flatMap((c) => [...optionsOf(c)]);
}

/** Candidates for the word at `index` given all words after the program name. */
export function complete(program: Command, index: number, words: readonly string[]): string[] {
  const current = words[index] ?? "";
  const path: Command[] = [program];
  let cmd = program;
  for (let i = 0; i < index; i++) {
    const w = words[i] ?? "";
    if (w.startsWith("-")) {
      const opt = allOptions(path).find((o) => o.long === w.split("=")[0] || o.short === w);
      if (opt && (opt.required || opt.optional) && !w.includes("=")) {
        if (i + 1 === index) return (opt.argChoices ?? []).filter((c) => c.startsWith(current));
        i++;
      }
      continue;
    }
    const next = cmd.commands.find((c) => c.name() === w || c.aliases().includes(w));
    if (next) {
      cmd = next;
      path.push(next);
    }
  }
  if (current.startsWith("-")) {
    return [...new Set(allOptions(path).flatMap((o) => (o.long ? [o.long] : [])))].filter((o) => o.startsWith(current));
  }
  return visible(cmd)
    .map((c) => c.name())
    .filter((n) => n.startsWith(current));
}

export function registerCompletion(cli: CliContext, program: Command): void {
  sub(cli, program, "completion <shell>", "Print a shell completion script (bash, zsh, fish, powershell)", [
    "source <(parspack completion bash)",
    "parspack completion zsh > \"${fpath[1]}/_parspack\"",
    "parspack completion fish > ~/.config/fish/completions/parspack.fish",
    "parspack completion powershell | Out-String | Invoke-Expression",
  ]).action((shell: string) => {
    if (!(SHELLS as readonly string[]).includes(shell)) throw usageError(`Unknown shell "${shell}"; use one of ${SHELLS.join(", ")}.`);
    cli.io.stdout.write(SCRIPTS[shell as (typeof SHELLS)[number]]);
  });
}
