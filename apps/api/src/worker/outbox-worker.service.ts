import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OUTBOX_SETTINGS, type OutboxSettings } from '../modules/outbox/outbox-settings';
import { WebhookDispatcher } from '../modules/webhooks/webhook-dispatcher.service';

/** Longest pause between attempts while every iteration keeps failing. */
const MAX_ERROR_BACKOFF_MS = 30_000;

/**
 * Polls the outbox and dispatches due events in batches until stopped.
 *
 * After a full batch it polls again immediately, since more events are probably waiting;
 * otherwise it sleeps for the poll interval. An iteration that throws is logged and followed by
 * a growing pause, and the loop keeps going. Stopping lets the batch in flight finish, bounded
 * by the shutdown timeout. The service never exits the process; the entry point does.
 */
@Injectable()
export class OutboxWorker {
  private readonly logger = new Logger(OutboxWorker.name);
  private readonly workerId: string = process.env.WORKER_ID || randomUUID();
  private running = false;
  private loop: Promise<void> | null = null;
  private wakeUp: (() => void) | null = null;

  constructor(
    private readonly dispatcher: WebhookDispatcher,
    @Inject(OUTBOX_SETTINGS) private readonly settings: OutboxSettings,
  ) {}

  isRunning(): boolean {
    return this.running;
  }

  getWorkerId(): string {
    return this.workerId;
  }

  /**
   * Starts the polling loop. Calling it while the loop is already running has no effect.
   */
  start(): void {
    if (this.running || this.loop) {
      return;
    }
    this.running = true;
    this.logger.log(
      `Outbox worker started (${this.workerId}, batch size ${this.settings.batchSize}, poll interval ${this.settings.pollIntervalMs}ms, lease ${this.settings.leaseMs}ms)`,
    );
    this.loop = this.run().finally(() => {
      this.loop = null;
      this.logger.log(`Outbox worker stopped (${this.workerId})`);
    });
  }

  /**
   * Stops claiming new batches and waits for the batch in flight, up to `timeoutMs`.
   * Resolves true when the loop finished, false when the timeout expired first; in that case
   * the batch keeps running and its leases expire if the process exits before it ends.
   */
  async stop(timeoutMs: number = this.settings.shutdownTimeoutMs): Promise<boolean> {
    this.running = false;
    this.wakeUp?.();

    const loop = this.loop;
    if (!loop) {
      return true;
    }

    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<false>(resolve => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const finished = await Promise.race([loop.then(() => true as const), timedOut]);
    clearTimeout(timer);

    if (!finished) {
      this.logger.warn(`Outbox worker did not finish its batch within ${timeoutMs}ms`);
    }
    return finished;
  }

  private async run(): Promise<void> {
    let consecutiveErrors = 0;

    while (this.running) {
      const batchSize = this.settings.batchSize;
      let delayMs = this.settings.pollIntervalMs;

      try {
        const batch = await this.dispatcher.dispatchPending(batchSize, this.workerId);
        consecutiveErrors = 0;

        if (batch.processedCount > 0) {
          this.logger.log(
            `Outbox worker ${this.workerId} batch: claimed ${batch.processedCount}, published ${batch.publishedCount}, failed ${batch.failedCount} (dead-lettered ${batch.deadLetteredCount})`,
          );
        }
        if (batch.processedCount >= batchSize) {
          delayMs = 0;
        }
      } catch (error) {
        consecutiveErrors += 1;
        delayMs = Math.min(
          this.settings.pollIntervalMs * 2 ** Math.min(consecutiveErrors, 10),
          Math.max(MAX_ERROR_BACKOFF_MS, this.settings.pollIntervalMs),
        );
        this.logger.error(
          `Outbox worker ${this.workerId} iteration failed (${consecutiveErrors} in a row), retrying in ${delayMs}ms`,
          error instanceof Error ? error.stack : String(error),
        );
      }

      if (this.running && delayMs > 0) {
        await this.sleep(delayMs);
      }
    }
  }

  /**
   * Waits for `ms`, or less if stop() is called in the meantime.
   */
  private sleep(ms: number): Promise<void> {
    return new Promise<void>(resolve => {
      const timer = setTimeout(() => {
        this.wakeUp = null;
        resolve();
      }, ms);
      this.wakeUp = () => {
        clearTimeout(timer);
        this.wakeUp = null;
        resolve();
      };
    });
  }
}
