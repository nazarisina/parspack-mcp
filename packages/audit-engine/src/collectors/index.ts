/** COLLECTORS: one per product supported by this version. */
import type { Product } from "@parspack/core";
import { cdnCollector } from "./cdn.js";
import type { Collector } from "./common.js";
import { domainCollector } from "./domain.js";
import { serverCollector } from "./server.js";
import { sslCollector } from "./ssl.js";

export type { Collector } from "./common.js";

export const COLLECTORS: Partial<Record<Product, Collector>> = {
  server: serverCollector,
  cdn: cdnCollector,
  ssl: sslCollector,
  domain: domainCollector,
};
