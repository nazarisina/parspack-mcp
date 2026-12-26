/** InventoryBuilder: collectors add resources and gaps; build() computes coverage (section 5.1). */
import { PRODUCTS, type Product } from "@parspack/core";
import type { CoverageStatus, Gap, Inventory, ProductCoverage, Resource, ResourceData, ResourceKind } from "../types.js";
import { productOfKind, resourceKey } from "./model.js";

export interface AddInput<K extends ResourceKind> {
  kind: K;
  id: string;
  name: string;
  parent?: string;
  data: ResourceData[K];
}

export class InventoryBuilder {
  private readonly resources = new Map<string, Resource>();
  private readonly gaps = new Map<Product, Gap[]>();
  private readonly status = new Map<Product, { status: CoverageStatus; reason?: string }>();

  /** Adds a resource; a key already present gets a numbered suffix so nothing is lost. Returns the key used. */
  add<K extends ResourceKind>(input: AddInput<K>): string {
    let id = input.id;
    let key = resourceKey(input.kind, id);
    for (let n = 2; this.resources.has(key); n++) {
      id = `${input.id}~${n}`;
      key = resourceKey(input.kind, id);
    }
    const resource: Resource<K> = {
      kind: input.kind,
      product: productOfKind(input.kind),
      key,
      id,
      name: input.name,
      ...(input.parent ? { parent: input.parent } : {}),
      data: input.data,
    };
    this.resources.set(key, resource as unknown as Resource);
    return key;
  }

  has(key: string): boolean {
    return this.resources.has(key);
  }

  gap(product: Product, gap: Gap): void {
    const list = this.gaps.get(product) ?? [];
    list.push(gap);
    this.gaps.set(product, list);
  }

  /** Records a product-level status decided by the collector (probe failure, no credentials). */
  setStatus(product: Product, status: CoverageStatus, reason?: string): void {
    this.status.set(product, { status, ...(reason ? { reason } : {}) });
  }

  build(products: readonly Product[], collectedAt: string): Inventory {
    const resources = [...this.resources.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const coverage: ProductCoverage[] = PRODUCTS.filter((p) => products.includes(p)).map((product) => {
      const gaps = this.gaps.get(product) ?? [];
      const fixed = this.status.get(product);
      const count = resources.filter((r) => r.product === product).length;
      const status: CoverageStatus = fixed?.status ?? (gaps.some((g) => g.reason !== "plan_limit") ? "partial" : "audited");
      return { product, status, resources: count, gaps, ...(fixed?.reason ? { reason: fixed.reason } : {}) };
    });
    return { collectedAt, resources, coverage };
  }
}
