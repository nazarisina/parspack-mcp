import { describe, expect, it } from "vitest";
import { domain, ok, runRule, zone } from "../helpers/resources.js";
import { casesFor } from "./cases.js";
import { runCases } from "./run-cases.js";

describe("Domains rules", () => runCases(casesFor("DOM-")));

describe("Domains rule details", () => {
  it("DOM-004 proposes the zone's nameservers", () => {
    const r = runRule("DOM-004", [domain("example.com", { nameservers: ok(["ns1.registrar.example", "ns2.registrar.example"]) }), zone("example.com")]);
    expect(r.remediation?.api?.arguments).toEqual({ domainId: "hash-example.com", ns1: { ns: "ns1.parspack.net" }, ns2: { ns: "ns2.parspack.net" } });
  });

  it("DOM-004 falls back to the registrar's CDN defaults when the zone nameservers are unknown", () => {
    const r = runRule("DOM-004", [
      domain("example.com", { nameservers: ok(["ns1.registrar.example"]), details: ok({ cdnNameservers: ["ns5.parspack.net"], hostNameservers: [] }) }),
      zone("example.com", { nameservers: { ok: false, gap: { operation: "cdn_get_ns_records", reason: "server_error", message: "x" } } }),
    ]);
    expect(r.outcome).toBe("fail");
    expect(r.remediation?.api?.arguments).toEqual({ domainId: "hash-example.com", ns1: { ns: "ns5.parspack.net" }, ns2: { ns: "ns5.parspack.net" } });
  });
});
