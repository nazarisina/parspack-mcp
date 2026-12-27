/** Section 12.2 helper unit tests: ports, CIDR, SPF/DMARC, Damerau-Levenshtein, dates, SSH keys, end of life. */
import { describe, expect, it } from "vitest";
import { daysSince, daysUntil, isoDate, parseDate, ymd } from "../../src/rules/helpers/dates.js";
import { checkSpf, dmarcPolicy, hostInZone, mxTarget, unquote } from "../../src/rules/helpers/dns.js";
import { OS_EOL, PHP_EOL, osEol, phpEol } from "../../src/rules/helpers/eol.js";
import { closestBase, comparableName, damerauLevenshtein, labelSuffixes, matchesBase } from "../../src/rules/helpers/fuzzy.js";
import { canonicalIp, coversPort, coversProtocol, inCidr, isIp, isPrivateIp, isWorld, normProtocol, parseIpv6, parsePorts } from "../../src/rules/helpers/net.js";
import { parseSshKey } from "../../src/rules/helpers/sshkey.js";
import { rsaPublicKey } from "../helpers/account.js";

describe("ports and protocols", () => {
  it.each([
    [undefined, "all"],
    [null, "all"],
    ["", "all"],
    ["0", "all"],
    ["all", "all"],
    ["ANY", "all"],
    ["*", "all"],
    ["1-65535", "all"],
    ["0-65535", "all"],
    ["22", [[22, 22]]],
    [22, [[22, 22]]],
    ["80,443", [[80, 80], [443, 443]]],
    ["8000 - 8100", [[8000, 8100]]],
    ["22,all", "all"],
    ["70000", []],
    ["100-20", []],
    ["ssh", []],
  ])("parsePorts(%j)", (input, expected) => expect(parsePorts(input)).toEqual(expected));

  it("protocols", () => {
    expect(normProtocol("")).toBe("all");
    expect(normProtocol(" TCP ")).toBe("tcp");
    expect(normProtocol("*")).toBe("all");
    const r = (protocol: string, ports: "all" | Array<[number, number]>) => ({ protocol, ports, addresses: [] });
    expect(coversProtocol(r("all", "all"), "tcp")).toBe(true);
    expect(coversProtocol(r("udp", "all"), "tcp")).toBe(false);
    expect(coversPort(r("icmp", "all"), 22)).toBe(false);
    expect(coversPort(r("tcp", [[20, 25]]), 22)).toBe(true);
    expect(coversPort(r("tcp", [[20, 21]]), 22)).toBe(false);
  });

  it("world addresses", () => {
    expect(isWorld(["10.0.0.0/8", "0.0.0.0/0"])).toBe(true);
    expect(isWorld(["::/0"])).toBe(true);
    expect(isWorld(["198.51.100.0/24"])).toBe(false);
  });
});

describe("IP and CIDR", () => {
  it("parses and compares addresses", () => {
    expect(isIp("203.0.113.10")).toBe(true);
    expect(isIp("2001:db8::1")).toBe(true);
    expect(isIp("256.1.1.1")).toBe(false);
    expect(isIp("example.com")).toBe(false);
    expect(parseIpv6("::ffff:203.0.113.10")).toBe(parseIpv6("::ffff:cb00:710a"));
    expect(parseIpv6("1::2::3")).toBeUndefined();
    expect(canonicalIp("2001:DB8:0:0:0:0:0:1")).toBe(canonicalIp("2001:db8::1"));
    expect(canonicalIp(" Mail.Example.com ")).toBe("mail.example.com");
  });

  it.each([
    ["10.1.2.3", "10.0.0.0/8", true],
    ["11.1.2.3", "10.0.0.0/8", false],
    ["172.31.255.255", "172.16.0.0/12", true],
    ["172.32.0.1", "172.16.0.0/12", false],
    ["203.0.113.10", "203.0.113.10", true],
    ["203.0.113.10", "0.0.0.0/0", true],
    ["2001:db8::5", "2001:db8::/32", true],
    ["2001:db9::5", "2001:db8::/32", false],
    ["10.0.0.1", "2001:db8::/32", false],
    ["10.0.0.1", "10.0.0.0/33", false],
  ])("inCidr(%s, %s) = %s", (ip, cidr, expected) => expect(inCidr(ip, cidr)).toBe(expected));

  it("private ranges", () => {
    for (const ip of ["10.0.0.1", "192.168.1.1", "172.16.5.4", "127.0.0.1", "100.64.0.1", "fd00::1", "fe80::1", "::1"]) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ["203.0.113.10", "8.8.8.8", "2001:db8::1"]) expect(isPrivateIp(ip), ip).toBe(false);
  });
});

describe("SPF and DMARC", () => {
  it.each([
    ["v=spf1 mx -all", {}],
    ["v=spf1 include:_spf.example.net ~all", {}],
    ["v=spf1 +all", { problem: "plus_all" }],
    ["v=spf1 a all", { problem: "plus_all" }],
    ["v=spf1 mx ?all", { problem: "soft_question" }],
    ["v=spf1 mx", { problem: "no_all" }],
    ["v=spf1 redirect=_spf.example.net", {}],
  ])("checkSpf(%s)", (record, expected) => expect(checkSpf(record)).toMatchObject(expected));

  it("dmarcPolicy", () => {
    expect(dmarcPolicy("v=DMARC1; p=none; rua=mailto:a@example.com")).toBe("none");
    expect(dmarcPolicy("v=DMARC1;p=Reject")).toBe("reject");
    expect(dmarcPolicy("v=DMARC1; sp=reject")).toBeUndefined();
  });

  it("TXT chunks and MX targets", () => {
    expect(unquote('"v=DKIM1; k=rsa; " "p=MIGf"')).toBe("v=DKIM1; k=rsa; p=MIGf");
    expect(unquote("plain")).toBe("plain");
    expect(mxTarget("mail.example.com.", "example.com")).toBe("mail.example.com");
    expect(mxTarget("10 mx.example.com.", "example.com")).toBe("mx.example.com");
    expect(mxTarget("mail", "example.com")).toBe("mail.example.com");
    expect(mxTarget("@", "example.com")).toBe("example.com");
    expect(hostInZone("example.com", "example.com")).toBe("@");
    expect(hostInZone("a.b.example.com", "example.com")).toBe("a.b");
    expect(hostInZone("example.org", "example.com")).toBeUndefined();
  });
});

describe("Damerau-Levenshtein and the SSL-004 matcher", () => {
  it.each([
    ["mahashid-gallery.ir", "mahshid-gallery.ir", 1],
    ["exmaple.com", "example.com", 1],
    ["ab", "ba", 1],
    ["example.com", "example.com", 0],
    ["", "abc", 3],
    ["abc", "", 3],
    ["kitten", "sitting", 3],
    ["ca", "abc", 3],
  ])("distance(%s, %s) = %i", (a, b, d) => {
    expect(damerauLevenshtein(a, b)).toBe(d);
    expect(damerauLevenshtein(b, a)).toBe(d);
  });

  it("names, suffixes and bases", () => {
    expect(comparableName(" *.WWW.Example.com. ")).toBe("example.com");
    expect(comparableName("*.shop.example.com")).toBe("shop.example.com");
    expect(comparableName("www.example.com")).toBe("example.com");
    expect(matchesBase("shop.example.com", "example.com")).toBe(true);
    expect(matchesBase("badexample.com", "example.com")).toBe(false);
    expect(labelSuffixes("a.b.c")).toEqual(["a.b.c", "b.c"]);
    expect(closestBase(["shop.exmaple.com"], ["example.com", "other.org"])).toMatchObject({ suffix: "exmaple.com", base: "example.com", distance: 1 });
    expect(closestBase([], ["example.com"])).toBeUndefined();
  });
});

describe("dates", () => {
  it.each([
    ["2026-12-26", "2026-12-26T00:00:00.000Z"],
    ["2026-12-26 10:30:00", "2026-12-26T10:30:00.000Z"],
    ["2026-12-26T10:30:00Z", "2026-12-26T10:30:00.000Z"],
    ["2026-12-26T10:30:00.000000Z", "2026-12-26T10:30:00.000Z"],
    ["2026-12-26T13:30:00+03:30", "2026-12-26T10:00:00.000Z"],
    ["2026-12-26T13:30:00+0330", "2026-12-26T10:00:00.000Z"],
    ["2026-12-26T10:30Z", "2026-12-26T10:30:00.000Z"],
  ])("parses %s", (input, iso) => expect(isoDate(input)).toBe(iso));

  it.each(["0000-00-00", "-0001-11-30T00:00:00+00:00", "1404/10/05", "2025/11/17", "2026-02-30", "2026-13-01", "", "yesterday"])("rejects %s", (input) => {
    expect(parseDate(input)).toBeUndefined();
  });

  it("rejects non-strings and counts whole days", () => {
    expect(parseDate(20261226)).toBeUndefined();
    const now = Date.parse("2026-12-26T10:00:00Z");
    expect(daysUntil(Date.parse("2027-01-02T10:00:00Z"), now)).toBe(7);
    expect(daysUntil(Date.parse("2027-01-02T09:59:59Z"), now)).toBe(6);
    expect(daysUntil(Date.parse("2026-12-25T10:00:00Z"), now)).toBe(-1);
    expect(daysSince(Date.parse("2026-11-15T10:00:00Z"), now)).toBe(41);
    expect(ymd(now)).toBe("2026-12-26");
  });
});

describe("SSH keys", () => {
  it.each([1024, 2048, 4096])("reads the RSA modulus size %i", (bits) => {
    expect(parseSshKey(rsaPublicKey(bits))).toEqual({ keyType: "ssh-rsa", bits });
  });

  it("key types and malformed input", () => {
    expect(parseSshKey("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI x")).toEqual({ keyType: "ssh-ed25519" });
    expect(parseSshKey("ssh-dss AAAAB3NzaC1kc3M x")).toEqual({ keyType: "ssh-dss" });
    expect(parseSshKey("ecdsa-sha2-nistp256 AAAA x")).toEqual({ keyType: "ecdsa-sha2-nistp256" });
    expect(parseSshKey("ssh-rsa !!!notbase64")).toEqual({});
    expect(parseSshKey("ssh-rsa AAAA")).toEqual({});
    expect(parseSshKey("not a key")).toEqual({});
    expect(parseSshKey(42)).toEqual({});
    const wrongType = Buffer.concat([Buffer.from([0, 0, 0, 7]), Buffer.from("ssh-dss")]).toString("base64");
    expect(parseSshKey(`ssh-rsa ${wrongType}`)).toEqual({});
  });
});

describe("end-of-life tables", () => {
  it("are valid and sorted by family and version", () => {
    for (const table of [OS_EOL, PHP_EOL]) {
      for (const e of table) expect(parseDate(e.eol), e.name).toBeDefined();
      const keys = table.map((e) => [e.family, ...e.version.split(".").map(Number)] as const);
      const sorted = [...keys].sort((a, b) => (a[0] !== b[0] ? (a[0] < b[0] ? -1 : 1) : a[1]! - b[1]! || (a[2] ?? 0) - (b[2] ?? 0)));
      expect(keys).toEqual(sorted);
    }
  });

  it.each([
    [{ distribution: "Ubuntu", slug: "ubuntu-18-04-x64" }, "Ubuntu 18.04"],
    [{ distribution: "ubuntu", name: "20.04 (LTS) x64" }, "Ubuntu 20.04"],
    [{ name: "Ubuntu20-x64" }, "Ubuntu 20.04"],
    [{ distribution: "debian", slug: "debian-10-x64" }, "Debian 10"],
    [{ name: "CentOS 7.9 x64" }, "CentOS 7"],
    [{ distribution: "ubuntu", slug: "ubuntu-24-04-x64" }, undefined],
    [{ distribution: "rocky", slug: "rocky-9" }, undefined],
    [{}, undefined],
  ])("osEol(%j)", (image, name) => expect(osEol(image)?.name).toBe(name));

  it("phpEol", () => {
    expect(phpEol("7.4.33")?.eol).toBe("2022-11-28");
    expect(phpEol("php81")?.name).toBe("PHP 8.1");
    expect(phpEol("9.9")).toBeUndefined();
    expect(phpEol("latest")).toBeUndefined();
  });
});
