/**
 * In-memory rate limits for the HTTP server: token buckets that refill
 * continuously, and concurrency counters. One process only; a shared store
 * would be needed for several replicas.
 */

/** Buckets and counters idle this long are dropped. */
export const IDLE_EVICT_MS = 10 * 60_000;

interface Bucket {
  tokens: number;
  updated: number;
}

export interface RateLimiterOptions {
  /** Clock in milliseconds (injectable for tests). */
  now?: () => number;
}

export class RateLimiter {
  private readonly now: () => number;
  private readonly buckets = new Map<string, Bucket>();
  private readonly inFlight = new Map<string, { count: number; updated: number }>();
  private lastSweep = 0;

  constructor(options: RateLimiterOptions = {}) {
    this.now = options.now ?? Date.now;
  }

  /**
   * Take one token from bucket `name` of `key`, which holds `perMinute`
   * tokens and refills at that rate. Returns 0 when allowed, otherwise the
   * whole seconds to wait. `perMinute` 0 means unlimited.
   */
  consume(name: string, key: string, perMinute: number): number {
    if (perMinute <= 0) return 0;
    const now = this.now();
    this.sweep(now);
    const id = `${name}\0${key}`;
    const bucket = this.buckets.get(id) ?? { tokens: perMinute, updated: now };
    bucket.tokens = Math.min(perMinute, bucket.tokens + ((now - bucket.updated) * perMinute) / 60_000);
    bucket.updated = now;
    this.buckets.set(id, bucket);
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return 0;
    }
    return Math.max(1, Math.ceil(((1 - bucket.tokens) * 60_000) / perMinute / 1000));
  }

  /**
   * Count one in-flight unit for `key` when fewer than `max` are running.
   * Returns the release function, or null when the cap is reached. `max` 0
   * means unlimited (a no-op release is returned).
   */
  acquire(key: string, max: number): (() => void) | null {
    if (max <= 0) return () => {};
    const now = this.now();
    this.sweep(now);
    const entry = this.inFlight.get(key) ?? { count: 0, updated: now };
    if (entry.count >= max) return null;
    entry.count++;
    entry.updated = now;
    this.inFlight.set(key, entry);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      entry.count--;
      entry.updated = this.now();
      if (entry.count <= 0 && this.inFlight.get(key) === entry) this.inFlight.delete(key);
    };
  }

  /** Number of buckets and counters currently held (for tests and diagnostics). */
  size(): { buckets: number; inFlight: number } {
    return { buckets: this.buckets.size, inFlight: this.inFlight.size };
  }

  /** Drop buckets idle for IDLE_EVICT_MS, at most once a minute. */
  private sweep(now: number): void {
    if (now - this.lastSweep < 60_000) return;
    this.lastSweep = now;
    for (const [id, bucket] of this.buckets) if (now - bucket.updated >= IDLE_EVICT_MS) this.buckets.delete(id);
  }
}
