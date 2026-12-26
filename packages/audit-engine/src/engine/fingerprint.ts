import { createHash } from "node:crypto";

/** sha256("v1\n" + ruleId + "\n" + resourceKey [+ "\n" + discriminator]), hex, first 20 characters (section 6.2). */
export function fingerprint(ruleId: string, resourceKey: string, discriminator?: string): string {
  const input = `v1\n${ruleId}\n${resourceKey}${discriminator ? `\n${discriminator}` : ""}`;
  return createHash("sha256").update(input, "utf8").digest("hex").slice(0, 20);
}
