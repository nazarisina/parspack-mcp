/**
 * MCP resources: the operation catalog as browsable JSON documents.
 *
 *   parspack://products                 products, tags and counts
 *   parspack://operations/{product}     every operation of one product (brief)
 *   parspack://operation/{id}           one operation with its input schema
 */
import { operationBrief, operationDetails, productSummaries } from "./catalog.js";
import type { Config } from "./config.js";
import { blockedArgValues } from "./gating.js";
import { PRODUCT_NAMES, PRODUCTS, type OperationDef, type Product } from "./types.js";

export const PRODUCTS_URI = "parspack://products";
export const OPERATIONS_TEMPLATE = "parspack://operations/{product}";
export const OPERATION_TEMPLATE = "parspack://operation/{id}";

const JSON_MIME = "application/json";

export interface ResourceEntry {
  uri: string;
  name: string;
  title?: string;
  description?: string;
  mimeType: string;
}

export interface ResourceTemplateEntry {
  uriTemplate: string;
  name: string;
  title?: string;
  description?: string;
  mimeType: string;
}

export class ResourceNotFound extends Error {}

export function listResources(operations: readonly OperationDef[], config: Config): ResourceEntry[] {
  return [
    {
      uri: PRODUCTS_URI,
      name: "products",
      title: "Parspack products and tags",
      description: "Every product with base URL, operation counts (total, enabled, read-only, destructive, billable) and tags.",
      mimeType: JSON_MIME,
    },
    ...config.products.map((product) => ({
      uri: `parspack://operations/${product}`,
      name: `operations-${product}`,
      title: `${PRODUCT_NAMES[product]} operations`,
      description: `All ${operations.filter((o) => o.product === product).length} ${PRODUCT_NAMES[product]} operations: id, method, path, summary, tag, parameters and safety flags.`,
      mimeType: JSON_MIME,
    })),
  ];
}

export function listResourceTemplates(): ResourceTemplateEntry[] {
  return [
    {
      uriTemplate: OPERATIONS_TEMPLATE,
      name: "operations",
      title: "Operations of a product",
      description: `Operations of one product. product: ${PRODUCTS.join(", ")}.`,
      mimeType: JSON_MIME,
    },
    {
      uriTemplate: OPERATION_TEMPLATE,
      name: "operation",
      title: "One operation",
      description: "Full details of one operation id (the generated tool name), including its JSON input schema.",
      mimeType: JSON_MIME,
    },
  ];
}

export function readResource(uri: string, operations: readonly OperationDef[], config: Config): { uri: string; mimeType: string; text: string } {
  const json = (value: unknown) => ({ uri, mimeType: JSON_MIME, text: JSON.stringify(value, null, 2) });
  if (uri === PRODUCTS_URI) {
    return json({ products: productSummaries(operations, config) });
  }
  const productMatch = /^parspack:\/\/operations\/([a-z]+)$/.exec(uri);
  if (productMatch) {
    const product = productMatch[1] as Product;
    if (!(PRODUCTS as readonly string[]).includes(product)) {
      throw new ResourceNotFound(`Unknown product "${product}". Valid: ${PRODUCTS.join(", ")}`);
    }
    const ops = operations.filter((o) => o.product === product);
    return json({
      product,
      name: PRODUCT_NAMES[product],
      enabled: config.products.includes(product),
      count: ops.length,
      operations: ops.map((op) => operationBrief(op, config)),
    });
  }
  const opMatch = /^parspack:\/\/operation\/([a-z0-9_]+)$/.exec(uri);
  if (opMatch) {
    const op = operations.find((o) => o.name === opMatch[1]);
    if (!op) throw new ResourceNotFound(`Unknown operation "${opMatch[1]}".`);
    const blocked = blockedArgValues(op, config);
    return json(operationDetails(op, config, blocked.size > 0 ? { [op.argGate!.arg]: Object.fromEntries(blocked) } : undefined));
  }
  throw new ResourceNotFound(`Unknown resource URI "${uri}". Try ${PRODUCTS_URI}, ${OPERATIONS_TEMPLATE} or ${OPERATION_TEMPLATE}.`);
}
