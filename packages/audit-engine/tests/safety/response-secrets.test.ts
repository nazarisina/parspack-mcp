/**
 * TASK5 §1: core redaction runs under the auditor's own sanitizer, so a secret
 * under a name the sanitizer does not know (here: PEM private keys in DNS TXT
 * records, which do reach the inventory and finding evidence) never reaches
 * a report or an inventory file. PARSPACK_SHOW_SECRETS is ignored.
 */
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EC_PRIVATE_KEY_PEM, leakedSecrets, PRIVATE_KEY_B64 } from "../../../core/tests/secret-fixtures.js";
import { runCli } from "../../src/cli/main.js";
import { auditCoreEnv } from "../../src/run.js";
import { FORMATS } from "../../src/types.js";
import { dns, mockAccount, zone, type Scenario } from "../helpers/account.js";
import { TOKEN } from "../helpers/audit.js";
import { captureIo } from "../helpers/io.js";

function leakyAccount(): Scenario {
  return {
    cdn: {
      zones: [
        zone("leaky.example", {
          records: [
            dns("@", "A", ["203.0.113.10"]),
            dns("@", "TXT", [PRIVATE_KEY_B64]),
            dns("backup", "TXT", [EC_PRIVATE_KEY_PEM]),
            dns("@", "TXT", ["v=spf1 -all"]),
          ],
        }),
      ],
    },
  };
}

async function runAll(env: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "audit-secrets-"));
  const account = mockAccount(leakyAccount());
  const io = captureIo({ env: { PARSPACK_API_TOKEN: TOKEN, PARSPACK_CONFIG_DIR: dir, ...env }, cwd: dir, fetch: account.fetch });
  const args = ["--no-config", "--products", "cdn", "--verbose", "--include-inventory", "--inventory-out", "inv.json", "-f", "json", "-o", "out.json"];
  for (const f of FORMATS) args.push("--report", `${f}=report.${f}`);
  const code = await runCli(args, io);
  const files = Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), "utf8")]));
  return { code, io, files, account };
}

describe("auditor: secrets in API responses never reach reports or inventories", () => {
  it("PEM private keys in DNS records are redacted in the inventory file, every report, stdout and stderr", async () => {
    const { code, io, files, account } = await runAll();
    expect(code).toBe(0);
    expect(account.calls.some((c) => c.operation === "cdn_index_dns_record")).toBe(true);
    expect(Object.keys(files).length).toBe(2 + FORMATS.length);
    for (const [name, text] of [["stdout", io.stdout.text], ["stderr", io.stderr.text], ...Object.entries(files)] as const) {
      expect(leakedSecrets(text), name).toEqual([]);
    }
    // The records are there, with their values replaced (the redaction ran, the data was not dropped).
    const inventory = files["inv.json"]!;
    expect(inventory).toContain("leaky.example");
    expect(inventory).toContain("v=spf1 -all");
    expect(inventory).toContain("[REDACTED]");
  });

  it("PARSPACK_SHOW_SECRETS=true is ignored by the auditor", async () => {
    expect(auditCoreEnv({ PARSPACK_SHOW_SECRETS: "true" }, { products: ["cdn"], limits: { timeoutMs: 30_000 } } as never).PARSPACK_SHOW_SECRETS).toBe("false");
    const { code, io, files } = await runAll({ PARSPACK_SHOW_SECRETS: "true" });
    expect(code).toBe(0);
    for (const text of [io.stdout.text, io.stderr.text, ...Object.values(files)]) expect(leakedSecrets(text)).toEqual([]);
    expect(files["inv.json"]).toContain("[REDACTED]");
  });
});
