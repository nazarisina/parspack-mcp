/** Section 12.3: the limiter, envelope handling, status classification and normalizers. */
import { describe, expect, it } from "vitest";
import { classifyStatus, envelopeError, unwrap } from "../../src/client/client.js";
import { createGuard } from "../../src/client/guard.js";
import { createLimiter } from "../../src/client/limiter.js";
import { normalizeDnsRecord, normalizeFirewall, normalizeReservedIp, normalizeSslOrder, normalizeVm, stoppedSince, bool, vmStatus } from "../../src/collectors/normalize.js";
import { probeStatus } from "../../src/collectors/common.js";
import { defaultThresholds } from "../../src/config/defaults.js";
import { InventoryBuilder } from "../../src/inventory/builder.js";
import { buildView } from "../../src/inventory/indexes.js";
import { parseInventory, serializeInventory } from "../../src/inventory/serialize.js";
import { UsageError } from "../../src/types.js";
import { fakeClock } from "../helpers/audit.js";
import { NOW, gap } from "../helpers/resources.js";

describe("limiter", () => {
  it("never runs more than N at once and never exceeds the rate", async () => {
    const clock = fakeClock(0);
    const limiter = createLimiter({ concurrency: 3, rps: 5, now: clock.now, sleep: clock.sleep });
    let active = 0;
    let peak = 0;
    const starts: number[] = [];
    const task = async () => {
      active++;
      peak = Math.max(peak, active);
      starts.push(clock.now());
      await clock.sleep(0);
      await new Promise((r) => setTimeout(r, 1));
      active--;
    };
    await Promise.all(Array.from({ length: 20 }, () => limiter.run(task)));
    expect(peak).toBeLessThanOrEqual(3);
    expect(starts).toHaveLength(20);
    // burst = concurrency (3) then 5 per second: 20 requests need at least (20 - 3) / 5 = 3.4 s
    expect(Math.max(...starts)).toBeGreaterThanOrEqual(3400);
    for (let i = 0; i < starts.length; i++) {
      const window = starts.filter((t) => t >= starts[i]! && t < starts[i]! + 1000).length;
      expect(window).toBeLessThanOrEqual(3 + 5);
    }
    expect(limiter.inFlight).toBe(0);
  });

  it("halveRate halves down to a floor of 1 per second", () => {
    const clock = fakeClock(0);
    const limiter = createLimiter({ concurrency: 1, rps: 5, now: clock.now, sleep: clock.sleep });
    limiter.halveRate();
    expect(limiter.rate).toBe(2.5);
    limiter.halveRate();
    limiter.halveRate();
    limiter.halveRate();
    expect(limiter.rate).toBe(1);
  });

  it("a 429 through the guard halves the rate and is remembered", async () => {
    const clock = fakeClock(0);
    const limiter = createLimiter({ concurrency: 2, rps: 8, now: clock.now, sleep: clock.sleep });
    const guard = createGuard({
      inner: async () => new Response("{}", { status: 429 }),
      allowedPrefixes: ["https://api.example"],
      limiter,
      maxRequests: 10,
      deadlineAt: 1e12,
      now: clock.now,
    });
    await guard.fetch("https://api.example/x", { method: "GET" });
    expect(guard.saw429()).toBe(true);
    expect(limiter.rate).toBe(4);
  });

  it("the budget throws the marker after maxRequests and stays exhausted", async () => {
    const clock = fakeClock(0);
    const guard = createGuard({
      inner: async () => new Response("{}"),
      allowedPrefixes: ["https://api.example"],
      limiter: createLimiter({ concurrency: 1, rps: 50, now: clock.now, sleep: clock.sleep }),
      maxRequests: 2,
      deadlineAt: 1e12,
      now: clock.now,
    });
    await guard.fetch("https://api.example/1", { method: "GET" });
    await guard.fetch("https://api.example/2", { method: "GET" });
    await expect(guard.fetch("https://api.example/3", { method: "GET" })).rejects.toThrow(/request budget reached/);
    expect(guard.budgetExhausted()).toBe(true);
    expect(guard.requests()).toBe(2);
  });
});

describe("envelopes and statuses", () => {
  it("unwrap", () => {
    expect(unwrap({ success: true, message: "ok", data: [1] })).toEqual([1]);
    expect(unwrap({ vms: [1], links: {}, meta: {} })).toEqual([1]);
    expect(unwrap({ a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
    expect(unwrap([1, 2])).toEqual([1, 2]);
  });

  it("envelopeError", () => {
    expect(envelopeError({ success: false, message: "nope" })).toBe("API error: nope");
    expect(envelopeError({ status: "error" })).toBe("API error: the API reported a failure");
    expect(envelopeError({ status: false })).toMatch(/API error/);
    expect(envelopeError({ status: "success", data: {} })).toBeUndefined();
    expect(envelopeError({ success: true })).toBeUndefined();
    expect(envelopeError("text")).toBeUndefined();
  });

  it.each([
    ["cdn", 401, {}, "unauthorized"],
    ["cdn", 403, { message: "service hasn't access to this action" }, "plan_limit"],
    ["cdn", 403, "service hasnt access to this action", "plan_limit"],
    ["cdn", 403, { message: "Forbidden" }, "forbidden"],
    ["ssl", 403, { message: "service hasn't access to this action" }, "forbidden"],
    ["cdn", 404, {}, "not_found"],
    ["cdn", 429, {}, "rate_limited"],
    ["cdn", 502, {}, "server_error"],
    ["cdn", 0, {}, "network"],
    ["cdn", 422, {}, "api_error"],
  ] as const)("%s HTTP %i -> %s", (product, status, body, reason) => {
    expect(classifyStatus({ product }, status, body)).toBe(reason);
  });

  it("probe failures decide the product status", () => {
    expect(probeStatus(gap("unauthorized"))).toBe("auth_failed");
    expect(probeStatus(gap("forbidden"))).toBe("no_access");
    expect(probeStatus(gap("denied"))).toBe("no_access");
    expect(probeStatus(gap("no_credentials"))).toBe("skipped");
    expect(probeStatus(gap("server_error"))).toBe("error");
  });
});

describe("normalizers", () => {
  it("survive missing fields, wrong types and null lists", () => {
    const vm = normalizeVm({ status: 42, networks: null, features: null, image: "ubuntu", backup_ids: null, size: "x" });
    expect(vm).toMatchObject({ status: "other", locked: false, publicIps: [], privateIps: [], backupCount: 0, snapshotCount: 0, image: {} });
    expect(vm.backupsEnabled).toBeUndefined();
    expect(normalizeFirewall({ inbound_rules: null, vm_ids: [1, "", null], pending_changes: "2" })).toEqual({ status: "", pendingChanges: 2, vmIds: ["1"], inbound: [], outbound: [] });
    expect(normalizeReservedIp({ ip: "203.0.113.9", vm: null })).toEqual({ ip: "203.0.113.9", vmId: null, locked: false });
    expect(normalizeReservedIp({ ip: "203.0.113.9", droplet_id: 7 })).toMatchObject({ vmId: "7" });
    const rec = normalizeDnsRecord({ host: "", type: "txt", proxy: null, records: [{ content: '"a" "b"', disabled: "1" }, null] }, "example.com");
    expect(rec).toEqual({ zone: "example.com", host: "@", fqdn: "example.com", type: "TXT", proxy: "", proxied: false, values: [{ content: "ab", disabled: true }] });
  });

  it("read numeric strings and boolean forms", () => {
    expect(normalizeVm({ status: "active", vcpus: "2", memory: "4096", size: { price_monthly: "10.5" } })).toMatchObject({ vcpus: 2, memoryMb: 4096, priceMonthly: 10.5 });
    expect([bool("yes"), bool("0"), bool(1), bool("maybe"), bool(2)]).toEqual([true, false, true, undefined, undefined]);
    expect(normalizeVm({ next_backup_window: null, features: [] }).backupsEnabled).toBe(false);
    expect(normalizeVm({ features: ["Backups"] }).backupsEnabled).toBe(true);
  });

  it("VM status vocabulary", () => {
    expect(["active", "running", "new", "off", "stopped", "archived", "rebooting"].map(vmStatus)).toEqual(["running", "running", "running", "stopped", "stopped", "archived", "other"]);
  });

  it("stop date from the newest power_off or shutdown action", () => {
    expect(
      stoppedSince([
        { type: "power_off", completed_at: "2026-10-01T00:00:00Z" },
        { type: "shutdown", completed_at: "-0001-11-30T00:00:00+00:00", started_at: "2026-11-01T00:00:00Z" },
        { type: "power_on", completed_at: "2026-12-01T00:00:00Z" },
        "junk",
      ]),
    ).toBe("2026-11-01T00:00:00.000Z");
    expect(stoppedSince([])).toBeNull();
  });

  it("SSL orders: invoice status forms, dates and states", () => {
    const t = defaultThresholds();
    expect(normalizeSslOrder({ id: "1", domain: "Example.COM.", status: "ACTIVE", invoice_status: "Paid", end_cert: "2027-01-01" }, NOW, t)).toMatchObject({
      domain: "example.com",
      state: "issued",
      paid: true,
      expiresAt: "2027-01-01T00:00:00.000Z",
    });
    expect(normalizeSslOrder({ status: "active", expire_date: "2026-01-01" }, NOW, t).state).toBe("expired");
    expect(normalizeSslOrder({ status: "revoked", invoice_status: 0 }, NOW, t)).toMatchObject({ state: "inactive", paid: false });
    expect(normalizeSslOrder({ status: "mystery", wildcard: "1" }, NOW, t)).toMatchObject({ state: "pending", statusKnown: false, wildcard: true });
  });
});

describe("inventory", () => {
  it("duplicate keys get a numbered suffix", () => {
    const b = new InventoryBuilder();
    const data = { ip: "1.1.1.1", vmId: null, locked: false };
    expect(b.add({ kind: "server.reserved_ip", id: "x", name: "x", data })).toBe("server.reserved_ip:x");
    expect(b.add({ kind: "server.reserved_ip", id: "x", name: "x", data })).toBe("server.reserved_ip:x~2");
    expect(b.add({ kind: "server.reserved_ip", id: "x", name: "x", data })).toBe("server.reserved_ip:x~3");
  });

  it("coverage: plan limits do not make a product partial; other gaps do", () => {
    const b = new InventoryBuilder();
    b.gap("cdn", gap("plan_limit"));
    b.gap("ssl", gap("server_error"));
    const inv = b.build(["cdn", "ssl", "domain"], "t");
    expect(inv.coverage.map((c) => [c.product, c.status])).toEqual([
      ["cdn", "audited"],
      ["ssl", "partial"],
      ["domain", "audited"],
    ]);
    const view = buildView(inv);
    expect(view.has("ssl")).toBe(true);
    expect(view.listFailed("test_operation")).toBe(true);
  });

  it("serializes with sorted keys and parses back; rejects other versions and shapes", () => {
    const b = new InventoryBuilder();
    b.add({ kind: "server.reserved_ip", id: "1.1.1.1", name: "1.1.1.1", data: { vmId: null, ip: "1.1.1.1", locked: false } });
    const inv = b.build(["server"], "2026-12-26T10:00:00.000Z");
    const text = serializeInventory(inv);
    expect(text.indexOf('"collectedAt"')).toBeLessThan(text.indexOf('"coverage"'));
    expect(text).toContain('"inventoryVersion": 1');
    expect(parseInventory(text)).toEqual(inv);
    expect(() => parseInventory("{")).toThrow(UsageError);
    expect(() => parseInventory("[]")).toThrow(/not a JSON object/);
    expect(() => parseInventory('{"inventoryVersion":2}')).toThrow(/inventoryVersion 2/);
    expect(() => parseInventory('{"inventoryVersion":1}')).toThrow(/missing collectedAt/);
    expect(() => parseInventory('{"inventoryVersion":1,"collectedAt":"t","coverage":[],"resources":[{"key":"k","id":"i","name":"n","data":{},"kind":"x.y"}]}')).toThrow(/unknown kind/);
    expect(() => parseInventory('{"inventoryVersion":1,"collectedAt":"t","coverage":[{"product":"vps"}],"resources":[]}')).toThrow(/coverage\[0\]/);
  });
});
