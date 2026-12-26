/** Default thresholds (section 11.3) and run limits (11.6). */
import type { Limits, Thresholds } from "../types.js";

export const SSL_ISSUED_STATUSES = ["active", "final_verify", "final_certificate", "issued", "completed"];
export const SSL_INACTIVE_STATUSES = ["suspended", "cancelled", "canceled", "revoked", "refunded", "terminated"];
/** Statuses known to mean "pending" (anything else unknown also counts as pending, with a notice). */
export const SSL_PENDING_STATUSES = ["first", "final_approval", "pending", "processing", "waiting"];

export const DEFAULT_THRESHOLDS: Thresholds = {
  certExpiryDays: { critical: 7, high: 30 },
  domainExpiryDays: { critical: 7, high: 30, medium: 60 },
  zoneExpiryDays: 14,
  sslPendingDays: 3,
  unpaidOrderDays: 14,
  stoppedVmDays: 7,
  snapshotMaxAgeDays: 180,
  hstsMinMaxAge: 15_552_000,
  sshRsaMinBits: 2048,
  sensitivePorts: [3306, 5432, 1433, 1521, 27017, 6379, 11211, 9200, 5984, 2375, 5900],
  loginPathPattern: "(login|signin|sign-in|wp-login|wp-admin|admin|auth|oauth|otp|register|xmlrpc|/api/)",
  trafficUsagePercent: 80,
  fuzzyMaxDistance: 2,
  lockExemptTlds: ["ir"],
  whoisExemptTlds: ["ir"],
  sslIssuedStatuses: SSL_ISSUED_STATUSES,
  sslInactiveStatuses: SSL_INACTIVE_STATUSES,
  backupMaxAgeDays: 7,
  hostUsagePercent: 90,
  hostDueDays: 14,
  maxExtraFtpAccounts: 3,
  podRestartMax: 5,
  paasCreditRunwayDays: 7,
  idleTrafficBytesPerDay: 10_485_760,
};

export const DEFAULT_LIMITS: Limits = {
  concurrency: 4,
  rps: 5,
  maxRequests: 5000,
  timeoutMs: 30_000,
  deadlineMs: 900_000,
};

export const LIMIT_RANGES = {
  concurrency: [1, 16],
  rps: [1, 50],
  maxRequests: [1, 1_000_000],
  timeoutSeconds: [1, 600],
  deadlineSeconds: [1, 86_400],
} as const;

/** Deep copy of the defaults (callers may mutate the result). */
export const defaultThresholds = (): Thresholds => structuredClone(DEFAULT_THRESHOLDS);
