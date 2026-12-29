#!/usr/bin/env node
/**
 * Smoke test of multi-tenant mode against the BUILT server (DESIGN §14 A6):
 * starts parspack-mcp --http --multi-tenant against a local stub API, sends
 * tools/list without a token, then one call each for tenants A and B.
 *
 * Checks: tools/list lists parspack_confirm; the stub saw each tenant's own
 * token; neither token appears in the other tenant's output; no token appears
 * on stderr (PARSPACK_DEBUG=true) or stdout.
 *
 *   npm run build && node scripts/smoke-multitenant.mjs
 */
import { baseUrlEnv, callTool, check, finish, rpc, startServer, startStub } from "./smoke-lib.mjs";

const A = "canary_tenant_A_7f3c9e1d5b2a4680";
const B = "canary_tenant_B_2d8e4a6c0f1b3957";

const stub = await startStub();
// The default per-tenant cap (4 calls in flight) would refuse the 5th of the parallel calls below; this smoke test is about isolation.
const server = await startServer(["--multi-tenant"], { ...baseUrlEnv(stub.base), PARSPACK_DEBUG: "true", PARSPACK_MAX_CONCURRENT_PER_TENANT: "10" });
try {
  console.log(`smoke-multitenant: server ${server.url}, stub ${stub.base}`);

  const { result: list } = await rpc(server.url, "tools/list", {});
  const names = list.tools.map((t) => t.name);
  check(names.includes("parspack_confirm"), "tools/list without a token lists parspack_confirm");
  check(stub.seen.length === 0, "tools/list sent nothing to the API");

  const noToken = await callTool(server.url, "parspack_call_operation", { operation: "server_list_all_vms", arguments: {} });
  check(noToken.isError && /No Parspack token for the server API/.test(noToken.text), "a call without a token returns the credential hint");
  check(stub.seen.length === 0, "a call without a token sends nothing");

  const a = await callTool(server.url, "parspack_call_operation", { operation: "server_list_all_vms", arguments: {} }, { "X-Parspack-Token": A });
  const b = await callTool(server.url, "parspack_call_operation", { operation: "server_list_all_vms", arguments: {} }, { "X-Parspack-Token": B });
  check(!a.isError && !b.isError, "both tenants' calls succeed");
  check(stub.seen[0]?.authorization === `Bearer ${A}`, "the stub saw tenant A's token on A's request");
  check(stub.seen[1]?.authorization === `Bearer ${B}`, "the stub saw tenant B's token on B's request");
  check(!a.raw.includes(B) && !a.raw.includes(A), "A's output contains neither token (the echoed one is redacted)");
  check(!b.raw.includes(A) && !b.raw.includes(B), "B's output contains neither token");
  check(a.raw.includes("[REDACTED]") && b.raw.includes("[REDACTED]"), "the echoed tokens were scrubbed, not absent");

  // Interleaved, concurrent calls.
  const both = await Promise.all(
    Array.from({ length: 10 }, (_, i) => {
      const token = i % 2 === 0 ? A : B;
      return callTool(server.url, "parspack_call_operation", { operation: "server_list_all_vms", arguments: {} }, { "X-Parspack-Token": token }).then((r) => ({ token, r }));
    }),
  );
  check(both.every(({ token, r }) => !r.raw.includes(token === A ? B : A)), "10 interleaved calls: no output carries the other tenant's token");
  const sent = stub.seen.slice(2).map((s) => s.authorization);
  check(sent.filter((h) => h === `Bearer ${A}`).length === 5 && sent.filter((h) => h === `Bearer ${B}`).length === 5, "10 interleaved calls: 5 requests with each token");

  check(server.io.stderr.includes("[tenant "), "debug lines carry the tenant key");
  check(!server.io.stderr.includes(A) && !server.io.stderr.includes(B), "no token on stderr (PARSPACK_DEBUG=true)");
  check(server.io.stdout === "", "nothing on stdout");
} finally {
  server.stop();
  await stub.close();
}
finish("smoke-multitenant");
