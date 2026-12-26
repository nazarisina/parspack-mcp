/**
 * @parspack/audit-engine: read-only collectors, inventory, rules, scoring,
 * suppressions, reporters and the parspack-audit command line. Private:
 * bundled into parspack-auditor (and, from v0.2, parspack-cli and parspack-mcp).
 */
export * from "./types.js";
export * from "./version.js";
export { runAudit, auditPlan, auditCoreEnv, restrictInventory, USER_AGENT, type AuditDeps, type ProgressEvent } from "./run.js";
export { runCli, resolveOptions, exitFor, EXIT } from "./cli/main.js";
export { nodeIo, type Io, type OutStream } from "./cli/io.js";
export { HELP, FLAGS, DOCUMENTED_FLAGS, ENV_VARS, parseFlags } from "./cli/args.js";
export { RULES, RULES_BY_ID, RULE_ID, ID_PREFIX } from "./rules/registry.js";
export { defineRule, describeRemediation, type RuleDef, type RuleContext, type AnyRule } from "./rules/define.js";
export { AUDIT_OPERATIONS, NEVER_CALL, assertAllowlist, allowlistViolation, type AuditOperation } from "./client/allowlist.js";
export { render, RENDERERS, FORMAT_EXTENSIONS, renderHtml, renderJson, renderJunit, renderMarkdown, renderSarif, renderTerminal } from "./report/index.js";
export { REPORT_JSON_SCHEMA, validateSchema } from "./report/schema.js";
export { EN, FA, FA_RULES, ruleText, strings } from "./report/i18n/index.js";
export { demoInventory, DEMO_LABEL } from "./demo/inventory.js";
export { serializeInventory, parseInventory, INVENTORY_VERSION } from "./inventory/serialize.js";
export { DEFAULT_THRESHOLDS, DEFAULT_LIMITS } from "./config/defaults.js";
export { THRESHOLD_KEYS } from "./config/schema.js";
export { OS_EOL, PHP_EOL } from "./rules/helpers/eol.js";
export { ruleAnchor } from "./report/sarif.js";
