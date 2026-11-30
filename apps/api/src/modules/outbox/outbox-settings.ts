import type { ConfigService } from '@nestjs/config';
import type { EnvironmentConfig } from '../../config/configuration';

/**
 * Injection token for the outbox dispatch and worker settings.
 */
export const OUTBOX_SETTINGS = Symbol('OUTBOX_SETTINGS');

export interface OutboxSettings {
  pollIntervalMs: number;
  batchSize: number;
  leaseMs: number;
  maxAttempts: number;
  retryMaxDelayMs: number;
  shutdownTimeoutMs: number;
}

/**
 * Reads the validated outbox settings. Defaults and bounds live in the environment schema.
 */
export function outboxSettingsFromConfig(
  config: ConfigService<EnvironmentConfig, true>,
): OutboxSettings {
  return {
    pollIntervalMs: config.get('OUTBOX_POLL_INTERVAL_MS', { infer: true }),
    batchSize: config.get('OUTBOX_BATCH_SIZE', { infer: true }),
    leaseMs: config.get('OUTBOX_LEASE_MS', { infer: true }),
    maxAttempts: config.get('OUTBOX_MAX_ATTEMPTS', { infer: true }),
    retryMaxDelayMs: config.get('OUTBOX_RETRY_MAX_DELAY_MS', { infer: true }),
    shutdownTimeoutMs: config.get('OUTBOX_SHUTDOWN_TIMEOUT_MS', { infer: true }),
  };
}
