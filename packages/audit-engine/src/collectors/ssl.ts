/** SSL collector: one paged list of orders. */
import { isObj } from "@parspack/core";
import { notePartial, probeFailed, type Collector } from "./common.js";
import { normalizeSslOrder, text } from "./normalize.js";

export const sslCollector: Collector = {
  product: "ssl",
  probe: "ssl_list_all_ssl_orders",
  plan: [{ operation: "ssl_list_all_ssl_orders", per: "account (paged)" }],
  async collect(client, inv, opts, ctx) {
    const orders = await client.list("ssl_list_all_ssl_orders");
    if (probeFailed(inv, "ssl", orders)) return;
    notePartial(inv, "ssl", orders);
    for (const raw of orders.value.filter(isObj)) {
      const id = text(raw.id);
      if (!id) continue;
      const data = normalizeSslOrder(raw, ctx.now, opts.thresholds);
      inv.add({ kind: "ssl.order", id, name: data.domain || id, data });
    }
  },
};
