/**
 * SSH public key parsing (section 5.2): the key type, and for ssh-rsa the
 * modulus bit length read from the base64 blob. The key text is never stored.
 */
export interface ParsedKey {
  keyType?: string;
  bits?: number;
}

function readField(buf: Buffer, offset: number): { value: Buffer; next: number } | undefined {
  if (offset + 4 > buf.length) return undefined;
  const len = buf.readUInt32BE(offset);
  const start = offset + 4;
  if (start + len > buf.length) return undefined;
  return { value: buf.subarray(start, start + len), next: start + len };
}

function bitLength(modulus: Buffer): number {
  let i = 0;
  while (i < modulus.length && modulus[i] === 0) i++; // a leading zero byte keeps the integer positive
  if (i === modulus.length) return 0;
  const first = modulus[i]!;
  return (modulus.length - i - 1) * 8 + (32 - Math.clz32(first));
}

export function parseSshKey(publicKey: unknown): ParsedKey {
  if (typeof publicKey !== "string") return {};
  const parts = publicKey.trim().split(/\s+/);
  const type = parts[0];
  if (!type || !/^(ssh|ecdsa|sk)-[a-z0-9@.-]+$/i.test(type)) return {};
  if (type === "ssh-dss") return { keyType: "ssh-dss" };
  if (type !== "ssh-rsa") return { keyType: type };
  const blob = parts[1];
  if (!blob || !/^[A-Za-z0-9+/]+={0,2}$/.test(blob)) return {};
  const buf = Buffer.from(blob, "base64");
  const t = readField(buf, 0);
  if (!t || t.value.toString("latin1") !== "ssh-rsa") return {};
  const e = readField(buf, t.next);
  if (!e) return {};
  const n = readField(buf, e.next);
  if (!n) return {};
  return { keyType: "ssh-rsa", bits: bitLength(n.value) };
}
