import { OUTBOX_RETRY_BASE_DELAY_MS, computeRetryDelayMs } from './outbox-backoff';

describe('Outbox retry backoff', () => {
  const maxDelayMs = 300_000;

  it('should scale the delay by the random factor within the exponential ceiling', () => {
    expect(computeRetryDelayMs(1, maxDelayMs, () => 0.5)).toBe(OUTBOX_RETRY_BASE_DELAY_MS);
    expect(computeRetryDelayMs(3, maxDelayMs, () => 0.5)).toBe(4 * OUTBOX_RETRY_BASE_DELAY_MS);
    expect(computeRetryDelayMs(3, maxDelayMs, () => 0.25)).toBe(2 * OUTBOX_RETRY_BASE_DELAY_MS);
  });

  it('should return zero when the random factor is zero (full jitter)', () => {
    expect(computeRetryDelayMs(5, maxDelayMs, () => 0)).toBe(0);
  });

  it('should never reach the ceiling for the attempt', () => {
    const almostOne = () => 0.999_999;
    expect(computeRetryDelayMs(1, maxDelayMs, almostOne)).toBeLessThan(
      2 * OUTBOX_RETRY_BASE_DELAY_MS,
    );
    expect(computeRetryDelayMs(4, maxDelayMs, almostOne)).toBeLessThan(
      16 * OUTBOX_RETRY_BASE_DELAY_MS,
    );
  });

  it('should cap the delay at the configured maximum', () => {
    expect(computeRetryDelayMs(30, maxDelayMs, () => 0.999_999)).toBeLessThan(maxDelayMs);
    expect(computeRetryDelayMs(30, maxDelayMs, () => 0.5)).toBe(maxDelayMs / 2);
    expect(computeRetryDelayMs(1_000, 10_000, () => 0.5)).toBe(5_000);
  });

  it('should clamp out-of-range random values and attempt numbers', () => {
    expect(computeRetryDelayMs(2, maxDelayMs, () => 1)).toBeLessThan(
      4 * OUTBOX_RETRY_BASE_DELAY_MS,
    );
    expect(computeRetryDelayMs(2, maxDelayMs, () => -1)).toBe(0);
    expect(computeRetryDelayMs(0, maxDelayMs, () => 0.5)).toBe(OUTBOX_RETRY_BASE_DELAY_MS / 2);
  });

  it('should return an integer number of milliseconds', () => {
    const delay = computeRetryDelayMs(3, maxDelayMs, () => 0.123_456);
    expect(Number.isInteger(delay)).toBe(true);
  });
});
