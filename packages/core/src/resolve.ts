/**
 * Name -> id resolution for human-friendly front ends: a VM by name or IP,
 * a CDN zone by domain, a hosting service by domain, a PaaS application by
 * name, a firewall or SSH key by name. Values that already look like an id
 * are used as they are (no request). Lookups are read-only list calls that
 * go through the normal gating; in dry-run mode the lookup request itself is
 * returned instead of being sent.
 */
import {
  callOp,
  findVms,
  findZones,
  isObj,
  listAll,
  normalizeDomain,
  UUID,
  type CuratedContext,
  type Dict,
  type VmMatch,
} from "./curated.js";
import type { DryRunRequest } from "./http.js";

export type ResolveErrorKind = "not_found" | "ambiguous" | "api" | "blocked";

export class ResolveError extends Error {
  constructor(
    message: string,
    readonly kind: ResolveErrorKind,
    readonly httpStatus?: number,
    readonly candidates: Dict[] = [],
  ) {
    super(message);
  }
}

export interface Resolved<T extends Dict = Dict> {
  kind: "resolved";
  /** The id to send to the API. */
  id: string;
  /** Human name of the resource (name or domain) when known, else the input. */
  label: string;
  /** True when a lookup request was needed. */
  lookedUp: boolean;
  /** Extra fields of the matched resource. */
  details: T;
}

export interface ResolveDryRun {
  kind: "dry_run";
  planned: DryRunRequest[];
  note: string;
}

export type ResolveOutcome<T extends Dict = Dict> = Resolved<T> | ResolveDryRun;

/** Cloud Server VM ids look like "63e1-971a-654f-6bac" (or are numeric). */
export const VM_ID = /^(?:[0-9a-f]{4}(?:-[0-9a-f]{4}){3}|\d+)$/i;

const direct = <T extends Dict>(id: string, details: T = {} as T): Resolved<T> => ({ kind: "resolved", id, label: id, lookedUp: false, details });

function apiError(what: string, error: string | undefined, status: number | undefined, blocked?: boolean): ResolveError {
  return new ResolveError(error ?? `Listing ${what} failed`, blocked ? "blocked" : "api", status);
}

function pick<T>(what: string, input: string, exact: T[], partial: T[], describe: (item: T) => Dict): T {
  if (exact.length === 1) return exact[0]!;
  if (exact.length > 1) {
    throw new ResolveError(`"${input}" matches ${exact.length} ${what}s; use the id instead.`, "ambiguous", undefined, exact.map(describe));
  }
  if (partial.length > 0) {
    throw new ResolveError(
      `No ${what} named exactly "${input}". Did you mean: ${partial.slice(0, 5).map((p) => JSON.stringify(describe(p).name ?? describe(p).domain ?? describe(p).id)).join(", ")}?`,
      "ambiguous",
      undefined,
      partial.map(describe),
    );
  }
  throw new ResolveError(`No ${what} found for "${input}".`, "not_found");
}

/** Read every page of a list (lookups are small; at most 20 pages). */
async function listItems(ctx: CuratedContext, operation: string, args: Record<string, unknown> = {}): Promise<unknown[] | ResolveDryRun> {
  const op = ctx.byName.get(operation);
  if (!op) throw new ResolveError(`Unknown operation ${operation}`, "api");
  const out = await listAll(ctx, op, args, 20);
  if (out.dryRun) {
    return { kind: "dry_run", planned: [out.dryRun], note: `Resolving the name needs ${operation} first; the main request depends on its result.` };
  }
  if (!out.ok) throw apiError(operation, out.error, out.status, out.blocked);
  return out.items;
}

/** A VM by id, IP address, reserved IP or exact name. */
export async function resolveVm(ctx: CuratedContext, input: string): Promise<ResolveOutcome> {
  const q = input.trim();
  if (VM_ID.test(q)) return direct(q);
  const out = await findVms(ctx, { query: q });
  if (out.status === "dry_run") return { kind: "dry_run", planned: out.planned, note: "Resolving the VM name needs the VM list first; the main request depends on it." };
  if (out.status === "error") throw new ResolveError(out.message, out.blocked ? "blocked" : "api", out.httpStatus);
  const matches = out.result.matches as VmMatch[];
  const exact = matches.filter((m) => m.match !== "name_partial");
  const partial = matches.filter((m) => m.match === "name_partial");
  const chosen = pick("VM", q, exact, partial, (m) => m.vm);
  return { kind: "resolved", id: String(chosen.vm.id), label: String(chosen.vm.name ?? chosen.vm.id), lookedUp: true, details: chosen.vm };
}

/** A CDN zone by uuid, domain, subdomain or URL (a subdomain resolves to its parent zone). */
export async function resolveZone(ctx: CuratedContext, input: string): Promise<ResolveOutcome> {
  const q = input.trim();
  if (UUID.test(q)) return direct(q);
  const found = await findZones(ctx, q);
  if (found.dryRun) return { kind: "dry_run", planned: [found.dryRun], note: "Resolving the zone domain needs the zone list first; the main request depends on it." };
  if (!found.ok) throw apiError("CDN zones", found.error, found.status, found.blocked);
  const exact = found.matches.filter((m) => m.match !== "partial");
  const partial = found.matches.filter((m) => m.match === "partial");
  // A subdomain may match a zone and its parent zone(s); the longest (most specific) wins.
  // Matches are sorted by kind, then by domain length (longest first): the first one is
  // the answer unless the next one is as good (same kind, same length: e.g. a duplicate).
  const domainLength = (m: (typeof exact)[number]): number => String(m.zone.domain ?? "").length;
  const best = exact.length > 1 && (exact[0]!.match !== exact[1]!.match || domainLength(exact[0]!) > domainLength(exact[1]!)) ? [exact[0]!] : exact;
  const chosen = pick("CDN zone", q, best, partial, (m) => m.zone);
  return { kind: "resolved", id: String(chosen.zone.uuid), label: String(chosen.zone.domain ?? chosen.zone.uuid), lookedUp: true, details: chosen.zone };
}

/** A hosting service by host id or domain. */
export async function resolveHost(ctx: CuratedContext, input: string): Promise<ResolveOutcome> {
  const q = input.trim();
  if (!q.includes(".")) return direct(q); // host ids are hashes; domains have a dot
  const items = await listItems(ctx, "hosting_retrieve_client_hosts");
  if (!Array.isArray(items)) return items;
  const domain = normalizeDomain(q);
  const hosts = items.filter(isObj);
  const exact = hosts.filter((h) => normalizeDomain(String(h.domain ?? "")) === domain || String(h.id) === q);
  const partial = hosts.filter((h) => String(h.domain ?? "").toLowerCase().includes(domain));
  const chosen = pick("hosting service", q, exact, partial, (h) => ({ id: h.id, domain: h.domain, status: h.status }));
  return { kind: "resolved", id: String(chosen.id), label: String(chosen.domain ?? chosen.id), lookedUp: true, details: chosen };
}

export interface PaasApp extends Dict {
  /** applicationServiceKind path value: "deployment" or "deploymentconfig". */
  kind: string;
  /** deploymentConfig path value (metadata.name). */
  name: string;
  namespace?: string;
  clusterId?: number;
  application?: string;
}

const kindParam = (kind: unknown): string => {
  const k = String(kind ?? "").toLowerCase();
  return k === "deployment" ? "deployment" : "deploymentconfig";
};

/** A PaaS application (deployment) by name. The main deployment of an application wins over its helpers (e.g. "-runner"). */
export async function resolvePaasApp(ctx: CuratedContext, input: string): Promise<ResolveOutcome<PaasApp>> {
  const q = input.trim();
  const items = await listItems(ctx, "paas_list_applications");
  if (!Array.isArray(items)) return items;
  const rows = items.filter(isObj);
  const name = (a: Dict): string => String(a.metadata?.name ?? "");
  const exact = rows.filter((a) => name(a) === q);
  const byApp = rows.filter((a) => a.metadata?.applicationName === q && name(a) === a.metadata?.applicationName);
  const partial = rows.filter((a) => name(a).includes(q));
  const chosen = pick("PaaS application", q, exact.length > 0 ? exact : byApp, partial, (a) => ({ name: name(a), namespace: a.metadata?.namespace, kind: a.kind }));
  const m = chosen.metadata ?? {};
  const cluster = Number(m.clusterId ?? m.cluster_id ?? chosen.cluster_id ?? chosen.cluster?.id);
  const app: PaasApp = {
    kind: kindParam(chosen.kind),
    name: name(chosen),
    ...(m.namespace ? { namespace: String(m.namespace) } : {}),
    ...(Number.isFinite(cluster) ? { clusterId: cluster } : {}),
    ...(m.applicationName ? { application: String(m.applicationName) } : {}),
  };
  return { kind: "resolved", id: app.name, label: app.name, lookedUp: true, details: app };
}

/** A Cloud Server firewall by numeric id or name. */
export async function resolveFirewall(ctx: CuratedContext, input: string): Promise<ResolveOutcome> {
  const q = input.trim();
  if (/^\d+$/.test(q)) return direct(q);
  const items = await listItems(ctx, "server_list_of_all_firewalls_for_a_user", { per_page: 100 });
  if (!Array.isArray(items)) return items;
  const rows = items.filter(isObj);
  const exact = rows.filter((f) => String(f.name ?? "") === q || String(f.id) === q);
  const partial = rows.filter((f) => String(f.name ?? "").toLowerCase().includes(q.toLowerCase()));
  const chosen = pick("firewall", q, exact, partial, (f) => ({ id: f.id, name: f.name }));
  return { kind: "resolved", id: String(chosen.id), label: String(chosen.name ?? chosen.id), lookedUp: true, details: chosen };
}

/** A Cloud Server SSH key by id, fingerprint or name. */
export async function resolveSshKey(ctx: CuratedContext, input: string): Promise<ResolveOutcome> {
  const q = input.trim();
  if (/^\d+$/.test(q) || /^([0-9a-f]{2}:){15}[0-9a-f]{2}$/i.test(q)) return direct(q);
  const items = await listItems(ctx, "server_list_all_ssh_keys", { per_page: 100 });
  if (!Array.isArray(items)) return items;
  const rows = items.filter(isObj);
  const exact = rows.filter((k) => String(k.name ?? "") === q);
  const partial = rows.filter((k) => String(k.name ?? "").toLowerCase().includes(q.toLowerCase()));
  const chosen = pick("SSH key", q, exact, partial, (k) => ({ id: k.id, name: k.name, fingerprint: k.fingerprint }));
  return { kind: "resolved", id: String(chosen.id), label: String(chosen.name ?? chosen.id), lookedUp: true, details: chosen };
}

/** A registered domain (Domains product) by domain name; returns its domainId hash. */
export async function resolveDomain(ctx: CuratedContext, input: string): Promise<ResolveOutcome> {
  const q = input.trim();
  if (!q.includes(".")) return direct(q);
  const items = await listItems(ctx, "domain_list_domains", { perpage: 100 });
  if (!Array.isArray(items)) return items;
  const domain = normalizeDomain(q);
  const rows = items.filter(isObj);
  const exact = rows.filter((d) => normalizeDomain(String(d.domain ?? "")) === domain);
  const partial = rows.filter((d) => String(d.domain ?? "").toLowerCase().includes(domain));
  const chosen = pick("domain", q, exact, partial, (d) => ({ id: d.id, domain: d.domain }));
  return { kind: "resolved", id: String(chosen.id), label: String(chosen.domain ?? chosen.id), lookedUp: true, details: chosen };
}

/** The display name of a VM given its id (for confirmation prompts); undefined when it cannot be read. */
export async function vmNameById(ctx: CuratedContext, id: string): Promise<string | undefined> {
  const res = await callOp(ctx, "server_retrieve_an_existing_vm", { id });
  if (!res.ok || !isObj(res.data)) return undefined;
  const vm = isObj(res.data.vm) ? res.data.vm : res.data;
  return typeof vm.name === "string" ? vm.name : undefined;
}
