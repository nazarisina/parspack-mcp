#!/usr/bin/env node
/**
 * Smoke test of the confirmation protocol against the BUILT server (DESIGN
 * §14 A7), in multi-tenant mode against a local stub API.
 *
 * Checks: a billable call returns confirmation_required and the stub saw no
 * write; an early confirm says "Too early"; tenant B cannot confirm A's
 * token; a confirm after the minimum age executes exactly one write; a second
 * confirm fails.
 *
 *   npm run build && node scripts/smoke-confirm.mjs
 */
import { baseUrlEnv, callTool, check, finish, sleep, startServer, startStub } from "./smoke-lib.mjs";

const A = "canary_confirm_A_4b7d1e9c3a5f2086";
const B = "canary_confirm_B_9e2c6a0d8f4b1735";
const MIN_AGE_MS = 1500;

const stub = await startStub((req) => {
  if (req.method === "GET" && req.path.endsWith("/sizes")) {
    return { status: 200, body: { sizes: [{ slug: "LinuxVPS2", price_monthly: 110000, price_hourly: 0 }], meta: { total: 1 } } };
  }
  if (req.method === "POST" && req.path.endsWith("/vms")) return { status: 202, body: { vm: { id: "vm-1", name: req.body?.name, status: "new" } } };
  return { status: 200, body: {} };
});
const writes = () => stub.seen.filter((s) => s.method !== "GET");

const server = await startServer(["--multi-tenant"], {
  ...baseUrlEnv(stub.base),
  PARSPACK_ALLOW_BILLING: "true",
  PARSPACK_CONFIRM_MIN_AGE_MS: String(MIN_AGE_MS),
});
try {
  console.log(`smoke-confirm: server ${server.url}, stub ${stub.base}`);
  const args = { name: "web-1", region: "ir-thr-fr1", size: "LinuxVPS2", image: "ubuntu-24-04" };
  const asA = { "X-Parspack-Token": A };
  const asB = { "X-Parspack-Token": B };

  const prepared = await callTool(server.url, "parspack_call_operation", { operation: "server_create_a_new_vm", arguments: args }, asA);
  const preview = JSON.parse(prepared.text);
  check(preview.confirmation_required === true && /^cfm_[0-9A-HJKMNP-TV-Z]{20}$/.test(preview.confirmation_token), "a billable call returns confirmation_required and a cfm_ token");
  check(writes().length === 0, "the stub saw no write after the preview");
  check(preview.quote?.status === "ok" && preview.quote.lines[0].amount === 110000, "the preview carries the price from server_list_all_vm_sizes");
  check(!prepared.raw.includes(A), "the preview does not contain the token");

  const token = preview.confirmation_token;
  const quote = "yes, create it";
  const early = await callTool(server.url, "parspack_confirm", { confirmation_token: token, user_approval_quote: quote }, asA);
  check(early.isError && early.text.startsWith("Too early"), 'an early confirm says "Too early"');
  check(writes().length === 0, "still no write");

  await sleep(MIN_AGE_MS + 300);
  const foreign = await callTool(server.url, "parspack_confirm", { confirmation_token: token, user_approval_quote: quote }, asB);
  check(foreign.isError && foreign.text === "Unknown or expired confirmation token. Prepare the action again.", "tenant B cannot confirm A's token (same error as unknown)");
  check(writes().length === 0, "no write after B's attempt");

  const confirmed = await callTool(server.url, "parspack_confirm", { confirmation_token: token, user_approval_quote: quote }, asA);
  check(!confirmed.isError && JSON.parse(confirmed.text).confirmed === true, "A's confirm after the minimum age executes");
  check(writes().length === 1, "exactly one write reached the stub");
  check(writes()[0]?.authorization === `Bearer ${A}`, "the write carries A's token");
  check(JSON.stringify(writes()[0]?.body) === JSON.stringify({ name: "web-1", region: "ir-thr-fr1", size: "LinuxVPS2", image: "ubuntu-24-04" }), "the write is exactly the previewed body");

  const again = await callTool(server.url, "parspack_confirm", { confirmation_token: token, user_approval_quote: quote }, asA);
  check(again.isError && /Unknown or expired/.test(again.text), "a second confirm fails");
  check(writes().length === 1, "still exactly one write");
  check(!server.io.stderr.includes(A) && !server.io.stderr.includes(B), "no token on stderr");
} finally {
  server.stop();
  await stub.close();
}
finish("smoke-confirm");
