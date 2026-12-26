export const PRODUCTS = ["server", "cdn", "ssl", "domain", "hosting", "paas"] as const;
export type Product = (typeof PRODUCTS)[number];

/** Display name of each product (the spec's x-tagGroups name). */
export const PRODUCT_NAMES: Record<Product, string> = {
  server: "Cloud Server",
  cdn: "CDN",
  ssl: "SSL",
  domain: "Domains",
  hosting: "Hosting",
  paas: "PaaS",
};

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ParamLocation = "path" | "query" | "header" | "body";

export interface ParamDef {
  /** Argument name exposed in the tool input schema. */
  name: string;
  /** Name on the wire (path placeholder, query key, header name or JSON body key). */
  wire: string;
  in: ParamLocation;
  required: boolean;
}

export type SecurityDef =
  | { type: "bearer" }
  | { type: "apiKey"; in: "header"; name: string };

export interface JsonSchema {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  [key: string]: unknown;
}

export interface ArgGate {
  /** Argument whose value decides whether a call is destructive / billable. */
  arg: string;
  destructive: string[];
  billable: string[];
}

/** How a list operation pages through results (detected from its query parameters). */
export interface PaginationDef {
  /** Query argument holding the page number. */
  page: string;
  /** Query argument holding the page size, when the operation has one. */
  perPage?: string;
}

export interface OperationDef {
  /** MCP tool name, also the operation id used by compact mode. */
  name: string;
  product: Product;
  /** x-tagGroups name, e.g. "Cloud Server". */
  group: string;
  tag: string;
  operationId: string;
  method: HttpMethod;
  path: string;
  /** Base URL from the path-level / operation-level `servers` entry. */
  server: string;
  summary: string;
  /**
   * Tool description for the model: summary, cleaned spec text, product and
   * tag, what it returns, key required params, pagination, safety flags, and
   * method + path. Under 600 characters.
   */
  description: string;
  /** Short note on the response shape, e.g. "a list under `vms` (paginated)". */
  returns?: string;
  pagination?: PaginationDef;
  deprecated: boolean;
  security: SecurityDef[];
  params: ParamDef[];
  /** JSON body keys that repeat a path parameter; filled from the path argument. */
  mirrors: { body: string; path: string; type?: string }[];
  inputSchema: JsonSchema & { type: "object"; properties: Record<string, JsonSchema> };
  /** GET without side effects. */
  readOnly: boolean;
  destructive: boolean;
  billable: boolean;
  argGate?: ArgGate;
}

export interface GeneratedCatalog {
  specFile: string;
  specTitle: string;
  operationCount: number;
  /** `field` / `operation` values seen in the spec's CDN rule-condition (rule_items) examples. */
  ruleItemVocabulary: { fields: string[]; operations: string[] };
  operations: OperationDef[];
}
