/**
 * Shared types of the audit engine: inventory (section 5), rules (6), scoring (8),
 * report (9) and options (4.1, 11). Plain data only.
 */
import type { Env, Product } from "@parspack/core";

export type { Env, Product };

// ------------------------------------------------------------------ severity

export type Severity = "critical" | "high" | "medium" | "low" | "info";
/** Most severe first. */
export const SEVERITIES: readonly Severity[] = ["critical", "high", "medium", "low", "info"];
export type Category = "security" | "reliability" | "cost" | "hygiene";
export const CATEGORIES: readonly Category[] = ["security", "reliability", "cost", "hygiene"];

/** Products this engine version collects and audits. */
export const SUPPORTED_PRODUCTS = ["server", "cdn", "ssl", "domain"] as const satisfies readonly Product[];

/** Index of a severity in SEVERITIES (0 = critical). */
export const severityRank = (s: Severity): number => SEVERITIES.indexOf(s);
/** True when `a` is at least as severe as `b`. */
export const atLeast = (a: Severity, b: Severity): boolean => severityRank(a) <= severityRank(b);

// ------------------------------------------------------------------ client

export type GapReason =
  | "plan_limit"
  | "forbidden"
  | "unauthorized"
  | "not_found"
  | "rate_limited"
  | "server_error"
  | "network"
  | "api_error"
  | "denied"
  | "budget"
  | "no_credentials";

export const GAP_REASONS: readonly GapReason[] = [
  "plan_limit",
  "forbidden",
  "unauthorized",
  "not_found",
  "rate_limited",
  "server_error",
  "network",
  "api_error",
  "denied",
  "budget",
  "no_credentials",
];

export interface Gap {
  operation: string;
  reason: GapReason;
  httpStatus?: number;
  message: string;
  resource?: string;
}
export type Fetched<T> = { ok: true; value: T } | { ok: false; gap: Gap };

/** The only exception runAudit throws; runCli maps it to exit codes 3, 4, 1. */
export class AuditAbort extends Error {
  constructor(
    public readonly kind: "safety" | "auth" | "runtime",
    message: string,
  ) {
    super(message);
    this.name = "AuditAbort";
  }
}

/** A usage or configuration problem (exit 2). */
export class UsageError extends Error {
  constructor(
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = "UsageError";
  }
}

// ------------------------------------------------------------------ inventory

export type ResourceKind =
  | "server.vm"
  | "server.firewall"
  | "server.ssh_key"
  | "server.snapshot"
  | "server.reserved_ip"
  | "cdn.zone"
  | "cdn.dns_record"
  | "ssl.order"
  | "domain.domain"
  | "hosting.host"
  | "hosting.site"
  | "hosting.cms"
  | "paas.account"
  | "paas.app"
  | "paas.configmap";

export const RESOURCE_KINDS: readonly ResourceKind[] = [
  "server.vm",
  "server.firewall",
  "server.ssh_key",
  "server.snapshot",
  "server.reserved_ip",
  "cdn.zone",
  "cdn.dns_record",
  "ssl.order",
  "domain.domain",
  "hosting.host",
  "hosting.site",
  "hosting.cms",
  "paas.account",
  "paas.app",
  "paas.configmap",
];

/** A separately fetched setting: present, or the reason it is missing. */
export type Fact<T> = { ok: true; value: T } | { ok: false; gap: Gap };

export interface VmData {
  status: "running" | "stopped" | "archived" | "other";
  rawStatus: string;
  locked: boolean;
  createdAt?: string;
  vcpus?: number;
  memoryMb?: number;
  diskGb?: number;
  sizeSlug?: string;
  priceMonthly?: number;
  region?: string;
  image: { distribution?: string; name?: string; slug?: string };
  publicIps: string[];
  privateIps: string[];
  /** undefined when the API returned neither `features` nor `next_backup_window` (section 16). */
  backupsEnabled?: boolean;
  backupCount: number;
  snapshotCount: number;
  vpcUuid?: string;
  stoppedSince?: Fact<string | null>;
}
export interface FirewallRule {
  protocol: string;
  ports: "all" | Array<[number, number]>;
  addresses: string[];
}
export interface FirewallData {
  status: string;
  pendingChanges: number;
  vmIds: string[];
  inbound: FirewallRule[];
  outbound: FirewallRule[];
}
export interface SshKeyData {
  fingerprint?: string;
  keyType?: string;
  bits?: number;
}
export interface SnapshotData {
  createdAt?: string;
  resourceId?: string;
  resourceType?: string;
  sizeGb?: number;
  status?: string;
}
export interface ReservedIpData {
  ip: string;
  vmId: string | null;
  region?: string;
  locked: boolean;
}

export interface RateLimitRule {
  id: string;
  name?: string;
  value: string;
  enabled: boolean;
  challenge?: string;
}
export interface AccessRule {
  id: string;
  type: string;
  value: string;
  action: string;
  enabled: boolean;
}
export interface ZoneCertificate {
  domain: string;
  status?: string;
  type?: string;
  expiresAt?: string;
  active?: boolean;
}
export interface ZoneData {
  uuid: string;
  shortId?: string;
  status: string;
  plan: string;
  expireAt?: string;
  service: Fact<{ proxy?: boolean; nsStatus?: boolean; billingCycle?: string; remainingDays?: number }>;
  dnssec: Fact<{ enabled?: boolean }>;
  ddos: Fact<{ action?: string; trustTime?: number; banTime?: number }>;
  hsts: Fact<{ enabled?: boolean; maxAge?: number }>;
  minTls: Fact<string>;
  httpsRedirect: Fact<{ enabled?: boolean }>;
  upstream: Fact<{ type?: string }>;
  rateLimits: Fact<RateLimitRule[]>;
  accessRules: Fact<AccessRule[]>;
  ipReputation: Fact<{ enabled?: boolean }>;
  waf: Fact<{ standards: Array<{ id: string; name: string; selected: boolean }>; customs: Array<{ id: string; name: string; selected: boolean }> }>;
  nameservers: Fact<{ assigned: string[]; current: string[] }>;
  certificates: Fact<ZoneCertificate[]>;
  cache: Fact<{ developerMode?: boolean; maintenanceMode?: boolean; cacheRule?: string; edgeCacheTtl?: number }>;
  traffic: Fact<{ usedBytes: number; limitBytes: number | null }>;
  dns: Fact<{ recordSets: number }>;
}
export interface DnsValue {
  content: string;
  disabled: boolean;
  priority?: number;
}
export interface DnsRecordData {
  zone: string;
  host: string;
  fqdn: string;
  type: string;
  ttl?: number;
  proxy: string;
  proxied: boolean;
  values: DnsValue[];
}
export interface SslOrderData {
  domain: string;
  sans: Array<{ name: string; isIp: boolean }>;
  wildcard: boolean;
  rawStatus: string;
  state: "issued" | "pending" | "expired" | "inactive";
  statusKnown: boolean;
  paid: boolean;
  productGroup?: string;
  createdAt?: string;
  expiresAt?: string;
}
export interface DomainData {
  hashId: string;
  status: string;
  regType?: string;
  registeredAt?: string;
  expiresAt?: string;
  paymentStatus?: string;
  retryable?: boolean;
  transferFailReason?: string | null;
  tld: string;
  details: Fact<{ locked?: boolean; cdnNameservers: string[]; hostNameservers: string[] }>;
  nameservers: Fact<string[]>;
  whoisProtection: Fact<boolean>;
}

/** Hosting and PaaS kinds are collected from v0.2; their data is opaque here. */
export type FutureData = Record<string, unknown>;

export interface ResourceData {
  "server.vm": VmData;
  "server.firewall": FirewallData;
  "server.ssh_key": SshKeyData;
  "server.snapshot": SnapshotData;
  "server.reserved_ip": ReservedIpData;
  "cdn.zone": ZoneData;
  "cdn.dns_record": DnsRecordData;
  "ssl.order": SslOrderData;
  "domain.domain": DomainData;
  "hosting.host": FutureData;
  "hosting.site": FutureData;
  "hosting.cms": FutureData;
  "paas.account": FutureData;
  "paas.app": FutureData;
  "paas.configmap": FutureData;
}

export interface Resource<K extends ResourceKind = ResourceKind> {
  kind: K;
  product: Product;
  /** Stable identity: `${kind}:${id}`. */
  key: string;
  id: string;
  name: string;
  parent?: string;
  data: ResourceData[K];
}

export type CoverageStatus = "audited" | "partial" | "no_access" | "auth_failed" | "skipped" | "error";
export interface ProductCoverage {
  product: Product;
  status: CoverageStatus;
  resources: number;
  gaps: Gap[];
  reason?: string;
}

export interface Inventory {
  collectedAt: string;
  resources: Resource[];
  coverage: ProductCoverage[];
}

// ------------------------------------------------------------------ rules

export type EvidenceValue = string | number | boolean | null | string[];
export type Evidence = Record<string, EvidenceValue>;

export interface RemediationApi {
  operation: string;
  arguments: Record<string, unknown>;
}
export interface Remediation {
  text: string;
  api?: RemediationApi;
}

export type CheckResult =
  | { status: "pass" }
  | {
      status: "fail";
      message: string;
      evidence: Evidence;
      severity?: Severity;
      remediation?: Partial<Remediation>;
      discriminator?: string;
    }
  | { status: "skip"; reason: string }
  /** The data was read but does not say either way: reported as not evaluated (never a finding). */
  | { status: "unknown"; detail: string };

export type CheckOutcome = "pass" | "fail" | "suppressed" | "not_evaluated";

export type NotEvaluatedReason = GapReason | "product_unavailable" | "rule_error" | "insufficient_data";

export interface CheckRecord {
  ruleId: string;
  product: Product;
  category: Category;
  resourceKey: string;
  outcome: CheckOutcome;
  /** Effective severity of the finding (fail and suppressed only). */
  severity?: Severity;
  /** not_evaluated only. */
  reason?: NotEvaluatedReason;
}

// ------------------------------------------------------------------ thresholds and options

export interface Thresholds {
  certExpiryDays: { critical: number; high: number };
  domainExpiryDays: { critical: number; high: number; medium: number };
  zoneExpiryDays: number;
  sslPendingDays: number;
  unpaidOrderDays: number;
  stoppedVmDays: number;
  snapshotMaxAgeDays: number;
  hstsMinMaxAge: number;
  sshRsaMinBits: number;
  sensitivePorts: number[];
  loginPathPattern: string;
  trafficUsagePercent: number;
  fuzzyMaxDistance: number;
  lockExemptTlds: string[];
  whoisExemptTlds: string[];
  sslIssuedStatuses: string[];
  sslInactiveStatuses: string[];
  backupMaxAgeDays: number;
  hostUsagePercent: number;
  hostDueDays: number;
  maxExtraFtpAccounts: number;
  podRestartMax: number;
  paasCreditRunwayDays: number;
  idleTrafficBytesPerDay: number;
}

export interface IgnoreEntry {
  rule: string;
  reason: string;
  expires: string;
  approvedBy?: string;
}
export interface WaiverEntry extends IgnoreEntry {
  resource: string;
}

export interface Limits {
  concurrency: number;
  rps: number;
  maxRequests: number;
  timeoutMs: number;
  deadlineMs: number;
}

export interface ResolvedOptions {
  products: Product[];
  rules: { include: string[]; exclude: string[]; severity: Record<string, Severity> };
  thresholds: Thresholds;
  suppressions: { ignore: IgnoreEntry[]; waivers: WaiverEntry[]; enabled: boolean };
  gates: { failOn: Severity | "none"; minScore: number | null; strict: boolean };
  limits: Limits;
  source: { kind: "api" } | { kind: "inventory"; inventory: Inventory } | { kind: "demo" };
  label: string | null;
  configFile: string | null;
  includeInventory: boolean;
}

// ------------------------------------------------------------------ scoring and report

export type Grade = "A" | "B" | "C" | "D" | "F" | "N/A";

export interface Score {
  score: number | null;
  grade: Grade;
  scoreWithoutSuppressions: number | null;
  gradeWithoutSuppressions: Grade;
  partial: boolean;
  rulesEvaluated: number;
  rulesFailing: number;
  open: Record<Severity, number>;
}

export interface ResourceRef {
  key: string;
  kind: ResourceKind;
  product: Product;
  id: string;
  name: string;
  parent?: string;
}

export interface FindingRemediation {
  text: string;
  api?: { operation: string; arguments: Record<string, unknown>; destructive: boolean; billable: boolean; cli: string };
}

export interface Finding {
  fingerprint: string;
  ruleId: string;
  severity: Severity;
  category: Category;
  product: Product;
  title: string;
  message: string;
  resource: ResourceRef;
  evidence: Evidence;
  remediation: FindingRemediation;
  references: string[];
  baseline?: "new" | "existing";
}

export interface Suppression {
  type: "ignore" | "waiver";
  reason: string;
  expires: string;
  approvedBy?: string;
}
export type SuppressedFinding = Finding & { suppression: Suppression };

export type NoticeCode =
  | "expired_suppression"
  | "unused_suppression"
  | "unknown_status"
  | "rule_error"
  | "rate_limited"
  | "budget_reached"
  | "plan_limited";

export interface Notice {
  code: NoticeCode;
  message: string;
  data?: Record<string, EvidenceValue>;
}

export interface CheckCounts {
  pass: number;
  fail: number;
  suppressed: number;
  notEvaluated: number;
}

export interface ReportRule {
  id: string;
  title: string;
  severity: Severity;
  category: Category;
  product: Product;
  resourceKind: ResourceKind;
  tags: string[];
  rationale: string;
  references: string[];
  checks: CheckCounts;
}

export interface NotEvaluatedEntry {
  ruleId: string;
  resource: ResourceRef;
  reason: NotEvaluatedReason;
  /** Why, for reason insufficient_data. */
  detail?: string;
}

export interface Report {
  $schema: string;
  schemaVersion: "1.0";
  tool: { name: "parspack-auditor"; version: string; rules: number; catalogOperations: number };
  run: {
    id: string;
    startedAt: string;
    finishedAt: string;
    durationMs: number;
    label: string | null;
    source: "api" | "inventory" | "demo";
    products: Product[];
    complete: boolean;
    requests: { total: number; failed: number; retried: number };
    options: {
      failOn: Severity | "none";
      minScore: number | null;
      strict: boolean;
      rulesSelected: number;
      suppressionsApplied: boolean;
      configFile: string | null;
      thresholds: Thresholds;
    };
  };
  summary: {
    grade: Grade;
    score: number | null;
    scoreWithoutSuppressions: number | null;
    partial: boolean;
    findings: Record<Severity, number> & { total: number };
    suppressed: number;
    resources: number;
    checks: CheckCounts;
  };
  scores: {
    overall: Score;
    byCategory: Record<Category, Score>;
    byProduct: Partial<Record<Product, Score>>;
  };
  coverage: ProductCoverage[];
  inventory: {
    counts: Partial<Record<ResourceKind, number>>;
    resources?: Resource[];
  };
  rules: ReportRule[];
  findings: Finding[];
  suppressed: SuppressedFinding[];
  notEvaluated: NotEvaluatedEntry[];
  notices: Notice[];
}

export interface RenderOptions {
  lang: "en" | "fa";
  color: boolean;
  width?: number;
  /** Per severity group; 0 or undefined = all. */
  maxFindings?: number;
  minSeverity: Severity;
  sarifAnchor: string;
  /** terminal: grade, counts and exit lines only. */
  quiet?: boolean;
  /** terminal, markdown: rationale and full evidence. */
  verbose?: boolean;
  /** terminal: the exit reason line, decided by the front end. */
  exitLine?: string;
  /** junit: the --fail-on level (threshold defaults to low). */
  failOn?: Severity | "none";
}

export const FORMATS = ["terminal", "json", "markdown", "html", "sarif", "junit"] as const;
export type Format = (typeof FORMATS)[number];
