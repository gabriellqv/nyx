/** Delay ceiling for the first retry is twice this value; it doubles with every attempt. */
export const OUTBOX_RETRY_BASE_DELAY_MS = 1000;

/** Keeps the exponent small enough that the ceiling never overflows to Infinity. */
const MAX_EXPONENT = 40;

/**
 * Exponential backoff with full jitter: a uniformly random delay between zero and
 * `min(maxDelayMs, base * 2^attempt)`. Spreading retries over the whole window keeps endpoints
 * that recover at the same time from being hit by every pending event at once.
 *
 * @param attempt number of failed attempts so far (1 after the first failure)
 * @param maxDelayMs upper bound for the delay
 * @param random source of randomness in [0, 1); injectable for tests
 */
export function computeRetryDelayMs(
  attempt: number,
  maxDelayMs: number,
  random: () => number = Math.random,
  baseDelayMs: number = OUTBOX_RETRY_BASE_DELAY_MS,
): number {
  const exponent = Math.min(Math.max(Math.floor(attempt), 0), MAX_EXPONENT);
  const ceiling = Math.min(maxDelayMs, baseDelayMs * 2 ** exponent);
  const factor = Math.min(Math.max(random(), 0), 1 - Number.EPSILON);
  return Math.floor(factor * ceiling);
}
