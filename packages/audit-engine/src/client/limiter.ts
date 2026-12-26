/**
 * One global semaphore (concurrency) plus a token bucket (requests per second),
 * used by the fetch guard. Clock and sleep are injectable for tests.
 */
export interface Limiter {
  run<T>(task: () => Promise<T>): Promise<T>;
  /** Halve the rate for the rest of the run (floor 1 per second). */
  halveRate(): void;
  readonly rate: number;
  readonly inFlight: number;
}

export interface LimiterOptions {
  concurrency: number;
  rps: number;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

export function createLimiter(o: LimiterOptions): Limiter {
  const concurrency = Math.max(1, Math.floor(o.concurrency));
  let rate = Math.max(1, o.rps);
  const burst = concurrency;
  let tokens = burst;
  let last = o.now();
  let active = 0;
  const waiting: Array<() => void> = [];

  const refill = (): void => {
    const t = o.now();
    if (t > last) {
      tokens = Math.min(burst, tokens + ((t - last) / 1000) * rate);
      last = t;
    }
  };

  const acquireSlot = async (): Promise<void> => {
    if (active < concurrency) {
      active++;
      return;
    }
    await new Promise<void>((resolve) => waiting.push(resolve));
  };
  const releaseSlot = (): void => {
    const next = waiting.shift();
    if (next) next(); // the slot passes directly to the next waiter
    else active--;
  };

  // Token acquisition is serialized so waiters do not overspend the bucket.
  let tokenChain: Promise<void> = Promise.resolve();
  const acquireToken = (): Promise<void> => {
    const step = tokenChain.then(async () => {
      for (;;) {
        refill();
        if (tokens >= 1) {
          tokens -= 1;
          return;
        }
        await o.sleep(Math.max(1, Math.ceil(((1 - tokens) / rate) * 1000)));
      }
    });
    tokenChain = step.catch(() => undefined);
    return step;
  };

  return {
    async run<T>(task: () => Promise<T>): Promise<T> {
      await acquireSlot();
      try {
        await acquireToken();
        return await task();
      } finally {
        releaseSlot();
      }
    },
    halveRate() {
      rate = Math.max(1, rate / 2);
    },
    get rate() {
      return rate;
    },
    get inFlight() {
      return active;
    },
  };
}
