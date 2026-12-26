import { describe, expect, it } from "vitest";
import { isCatchAll } from "../../src/rules/cdn.js";
import { dns, runRule, zone } from "../helpers/resources.js";
import { casesFor } from "./cases.js";
import { runCases } from "./run-cases.js";

describe("CDN rules", () => runCases(casesFor("CDN-")));

describe("CDN rule details", () => {
  it("catch-all rate-limit values", () => {
    for (const v of ["/*", "*", "/**", "https://example.com/*", "example.com/*"]) expect(isCatchAll(v), v).toBe(true);
    for (const v of ["/api/*", "https://example.com/login", "example.com", ""]) expect(isCatchAll(v), v).toBe(false);
  });

  it("CDN-010 proposes the exact direct record", () => {
    const r = runRule("CDN-010", [zone("example.com"), dns("example.com", "mx", "A", ["203.0.113.50"], { proxy: "cdn-no-caching", ttl: 120 }), dns("example.com", "@", "MX", ["mx.example.com."])], {
      target: "cdn.dns_record:example.com/@/MX",
    });
    expect(r.remediation?.api?.arguments).toEqual({
      zone_uuid: "uuid-example.com",
      host: "mx",
      type: "A",
      ttl: 120,
      proxy: "direct",
      records: [{ content: "203.0.113.50" }],
    });
  });

  it("CDN-005 keeps the zone's trust and ban times", () => {
    const r = runRule("CDN-005", [zone("example.com", { ddos: { ok: true, value: { action: "none", trustTime: 1800 } } })]);
    expect(r.remediation?.api?.arguments).toEqual({ zone_uuid: "uuid-example.com", action: "js", trust_time: 1800, ban_time: 900 });
  });
});
