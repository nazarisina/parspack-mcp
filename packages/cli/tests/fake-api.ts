/**
 * A fake of the whole Parspack API for CLI tests: every request is matched to
 * its catalog operation (method + path template), recorded, and answered with
 * canned, realistic data (overridable per operation).
 */
import { loadOperations, type FetchLike, type OperationDef } from "@parspack/core";

export const ZONE = "123e4567-e89b-12d3-a456-426614174000";

export interface FakeCall {
  op: OperationDef | undefined;
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: any;
}

export type FakeHandler = (call: FakeCall) => unknown;

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ROUTES = loadOperations()
  .map((op) => {
    const prefix = new URL(op.server).pathname.replace(/\/+$/, "");
    const template = `${prefix}${op.path}`;
    const placeholders = (template.match(/\{[^}]+\}/g) ?? []).length;
    const re = new RegExp(`^${escape(template).replace(/\\\{[^}]+\\\}/g, "[^/]+")}$`);
    return { op, re, placeholders };
  })
  // Literal paths win over templates ("/vms/actions" before "/vms/{id}").
  .sort((a, b) => a.placeholders - b.placeholders);

export function operationFor(method: string, url: URL): OperationDef | undefined {
  return ROUTES.find((r) => r.op.method === method && r.re.test(url.pathname))?.op;
}

export const fakeVm = (id: string, name: string, ip: string) => ({
  id,
  name,
  status: "active",
  memory: 2048,
  vcpus: 1,
  disk: 50,
  size_slug: "s-1vcpu-1gb",
  region: { slug: "tehran11", name: "Tehran" },
  image: { name: "Ubuntu 24.04", slug: "ubuntu24-cloudinit-qcow2" },
  networks: { v4: [{ ip_address: ip, type: "public" }], v6: [] },
});

const action = (status = "completed") => ({ action: { id: 1009851, status, type: "power_on" } });

/** Canned answers by operation name. */
export const CANNED: Record<string, FakeHandler> = {
  server_list_all_vms: () => ({ vms: [fakeVm("63e1-971a-654f-6bac", "web-1", "192.0.2.10"), fakeVm("63e1-971a-654f-6bad", "web-2", "192.0.2.11")], links: {}, meta: { total: 2 } }),
  server_retrieve_an_existing_vm: () => ({ vm: fakeVm("63e1-971a-654f-6bac", "web-1", "192.0.2.10") }),
  server_create_a_new_vm: () => ({ vm: fakeVm("63e1-971a-654f-6bae", "web-new", "192.0.2.12"), links: { actions: [{ id: 1009851, rel: "create" }] } }),
  server_initiate_a_vm_action: () => action("in-progress"),
  server_retrieve_a_vm_action: () => action(),
  server_retrieve_an_action: () => action(),
  server_list_all_images: () => ({ images: [{ id: 1, slug: "ubuntu24-cloudinit-qcow2", name: "Ubuntu 24.04", distribution: "Ubuntu", type: "distribution" }] }),
  server_list_all_vm_sizes: () => ({ sizes: [{ slug: "s-1vcpu-1gb", vcpus: 1, memory: 1024, disk: 25, price_monthly: 1250000, available: true, regions: ["tehran11"] }, { slug: "s-2vcpu-4gb", vcpus: 2, memory: 4096, disk: 80, price_monthly: 3500000, available: true }] }),
  server_list_all_data_center_regions: () => ({ regions: [{ slug: "tehran11", name: "Tehran", available: true, sizes: ["s-1vcpu-1gb"] }] }),
  server_list_of_all_firewalls_for_a_user: () => ({ firewalls: [{ id: 7, name: "web", status: "succeeded", inbound_rules: [{ protocol: "tcp", ports: "22", sources: { addresses: ["203.0.113.0/24"] } }], outbound_rules: [], droplet_ids: [] }], meta: { total: 1 } }),
  server_retrieve_an_existing_firewall: () => ({ firewall: { id: 7, name: "web", inbound_rules: [], outbound_rules: [], droplet_ids: ["63e1-971a-654f-6bac"] } }),
  server_list_all_ssh_keys: () => ({ ssh_keys: [{ id: 5, name: "laptop", fingerprint: "aa:bb" }, { id: 6, name: "old-laptop", fingerprint: "cc:dd" }], meta: { total: 2 } }),
  server_list_reserved_ips: () => ({ reserved_ips: [] }),
  cdn_get_service_list: () => ({ data: [{ uuid: ZONE, target_domain: "example.com", status: "active", plan: "free", expire_at: "2027-01-01" }] }),
  cdn_get_service: () => ({ data: { uuid: ZONE, target_domain: "example.com", status: "active", plan: "free" } }),
  cdn_get_ns_records: () => ({ data: ["ns1.parspack.net", "ns2.parspack.net"] }),
  cdn_index_dns_record: () => ({
    data: [
      { host: "www", type: "A", ttl: 300, proxy: "direct", records: [{ content: "203.0.113.10" }, { content: "203.0.113.11" }] },
      { host: "old", type: "A", ttl: 300, proxy: "direct", records: [{ content: "198.51.100.1" }] },
      { host: "@", type: "TXT", ttl: 3600, proxy: "direct", records: [{ content: "v=spf1 -all" }] },
      { host: "@", type: "MX", ttl: 3600, proxy: "direct", records: [{ content: "mail.example.com", priority: 10 }] },
    ],
  }),
  ssl_list_all_ssl_orders: () => ({ data: [{ id: 4821, domain: "example.com", status: "active", wildcard: false }], meta: { total: 1 } }),
  ssl_get_available_ssl_products: () => ({ data: [{ id: 1, name: "DV", price: 100000 }] }),
  domain_list_domains: () => ({ data: [{ id: "dom1", domain: "example.com", status: "Active", expirydate: "2027-01-01" }], meta: { current_page: 1, last_page: 1, total: 1 } }),
  domain_domain_availability_check: () => ({ data: [{ domain: "example.ir", available: true }] }),
  domain_show_tld_pricing: () => ({ data: { ir: { register: 100000 }, com: { register: 900000 } } }),
  hosting_retrieve_client_hosts: () => ({ data: [{ id: "h1abc", domain: "example.com", status: "Active", type: "linux", plan: "pro" }] }),
  hosting_host_detail: () => ({ data: { id: "h1abc", domain: "example.com", status: "Active", username: "exampleuser" } }),
  hosting_list_email_accounts: () => ({ data: [{ email: "info@example.com", user: "info", quota: 500 }] }),
  hosting_get_databases: () => ({ data: [{ name: "host_shop", users: ["host_shop"] }] }),
  hosting_list_cron_jobs: () => ({ data: [{ id: 3, command: "php cron.php", minute: "*/15" }] }),
  hosting_list_of_domains_ssl_status: () => ({ data: [{ domain: "example.com", ssl: true }] }),
  hosting_list_backups: () => ({ data: [{ id: 345, name: "daily", type: "full" }] }),
  paas_list_applications: () => ({ data: [{ kind: "Deployment", metadata: { name: "my-n8n", applicationName: "my-n8n", namespace: "ns-1", clusterId: 3, templateSlug: "n8n" }, status: { phase: "Running", ready: true, replicas: 1 } }] }),
  paas_get_environment_variables: () => ({ data: [{ name: "my-n8n", env: [{ name: "LOG_LEVEL", value: "info" }, { name: "DEBUG", value: "1" }] }] }),
  paas_list_backups: () => ({ data: [{ name: "backup-1", status: "Completed" }] }),
};

/** Default answers: a list for GETs, a success envelope for writes. */
function fallback(call: FakeCall): unknown {
  if (call.method === "GET") return { data: [] };
  return { success: true, message: "Done.", data: { id: 1 } };
}

export function fakeApi(overrides: Record<string, FakeHandler> = {}): { fetch: FetchLike; calls: FakeCall[] } {
  const calls: FakeCall[] = [];
  const fetch: FetchLike = async (raw, init) => {
    const url = new URL(raw);
    const method = String(init.method);
    const op = operationFor(method, url);
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    const call: FakeCall = { op, method, url, headers: { ...(init.headers as Record<string, string>) }, body };
    calls.push(call);
    if (!op) return Response.json({ message: `no operation for ${method} ${url.pathname}` }, { status: 404 });
    const handler = overrides[op.name] ?? CANNED[op.name] ?? fallback;
    const out = handler(call);
    return out instanceof Response ? out : Response.json(out);
  };
  return { fetch, calls };
}
