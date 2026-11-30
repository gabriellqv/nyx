import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { computeRetryDelayMs } from './outbox-backoff';
import { OUTBOX_SETTINGS, type OutboxSettings } from './outbox-settings';

/**
 * Result of recording a failed delivery attempt: scheduled for another attempt, or moved to the
 * `failed` dead-letter state because the attempt budget is used up.
 */
export type OutboxFailureOutcome = 'retry_scheduled' | 'dead_lettered';

export interface CreateOutboxEventParams {
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
}

export interface OutboxRecord {
  id: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: string;
  status: string;
  retryCount: number;
  maxRetries: number;
  nextRetryAt: Date;
  errorMessage: string | null;
  createdAt: Date;
  processedAt: Date | null;
  lockedAt: Date | null;
  lockedBy: string | null;
}

@Injectable()
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(OUTBOX_SETTINGS) private readonly settings: OutboxSettings,
  ) {}

  /**
   * Atomically records an outbox event.
   * Can accept a Prisma transaction client so the event is committed
   * in the exact same ACID transaction as the business operation.
   */
  async recordEvent(
    params: CreateOutboxEventParams,
    tx?: Prisma.TransactionClient,
  ): Promise<OutboxRecord> {
    const client = tx ?? this.prisma;

    const event = await client.outboxEvent.create({
      data: {
        id: randomUUID(),
        eventType: params.eventType,
        aggregateType: params.aggregateType,
        aggregateId: params.aggregateId,
        payload: JSON.stringify(params.payload),
        status: 'pending',
        retryCount: 0,
        maxRetries: this.settings.maxAttempts,
        nextRetryAt: new Date(),
      },
    });

    this.logger.debug(
      `Outbox event created: [${params.eventType}] for ${params.aggregateType}:${params.aggregateId}`,
    );

    return event;
  }

  /**
   * Fetches pending events eligible for dispatching.
   */
  async claimPending(
    limit = this.settings.batchSize,
    workerId: string = randomUUID(),
    leaseMilliseconds = this.settings.leaseMs,
  ): Promise<OutboxRecord[]> {
    const now = new Date();
    const expiredBefore = new Date(now.getTime() - leaseMilliseconds);

    return this.prisma.$queryRaw<OutboxRecord[]>`
      WITH eligible AS (
        SELECT id
        FROM outbox_events
        WHERE (status = 'pending' AND next_retry_at <= ${now})
           OR (status = 'processing' AND locked_at <= ${expiredBefore})
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      UPDATE outbox_events AS event
      SET status = 'processing', locked_at = ${now}, locked_by = ${workerId}
      FROM eligible
      WHERE event.id = eligible.id
      RETURNING
        event.id,
        event.event_type AS "eventType",
        event.aggregate_type AS "aggregateType",
        event.aggregate_id AS "aggregateId",
        event.payload,
        event.status,
        event.retry_count AS "retryCount",
        event.max_retries AS "maxRetries",
        event.next_retry_at AS "nextRetryAt",
        event.error_message AS "errorMessage",
        event.created_at AS "createdAt",
        event.processed_at AS "processedAt",
        event.locked_at AS "lockedAt",
        event.locked_by AS "lockedBy"
    `;
  }

  /**
   * Extends the lease held by a dispatcher while it sends webhooks.
   */
  async extendLease(id: string, workerId: string): Promise<boolean> {
    const result = await this.prisma.outboxEvent.updateMany({
      where: { id, status: 'processing', lockedBy: workerId },
      data: {
        lockedAt: new Date(),
      },
    });
    return result.count === 1;
  }

  /**
   * Marks an event published only if this dispatcher still owns its lease.
   */
  async markPublished(id: string, workerId: string): Promise<boolean> {
    const result = await this.prisma.outboxEvent.updateMany({
      where: { id, status: 'processing', lockedBy: workerId },
      data: {
        status: 'published',
        processedAt: new Date(),
        errorMessage: null,
        lockedAt: null,
        lockedBy: null,
      },
    });
    return result.count === 1;
  }

  /**
   * Records a failed delivery attempt. While attempts remain, the event goes back to `pending`
   * with a jittered exponential delay; once the budget is used up it stays `failed` (dead letter)
   * until an administrator requeues it. Returns null when this dispatcher no longer owns the lease.
   */
  async markFailed(
    id: string,
    workerId: string,
    errorMessage: string,
  ): Promise<OutboxFailureOutcome | null> {
    return this.prisma.$transaction(async tx => {
      const event = await tx.outboxEvent.findFirst({
        where: { id, status: 'processing', lockedBy: workerId },
      });
      if (!event) return null;

      const nextRetryCount = event.retryCount + 1;
      const isExhausted = nextRetryCount >= event.maxRetries;
      const delayMs = isExhausted
        ? 0
        : computeRetryDelayMs(nextRetryCount, this.settings.retryMaxDelayMs);
      const nextRetryAt = new Date(Date.now() + delayMs);

      await tx.outboxEvent.update({
        where: { id },
        data: {
          status: isExhausted ? 'failed' : 'pending',
          retryCount: nextRetryCount,
          nextRetryAt,
          errorMessage,
          lockedAt: null,
          lockedBy: null,
        },
      });

      if (isExhausted) {
        this.logger.error(
          `Outbox event ${id} moved to dead letter after ${nextRetryCount}/${event.maxRetries} attempts: ${errorMessage}`,
        );
        return 'dead_lettered';
      }

      this.logger.warn(
        `Outbox event ${id} delivery failed (attempt ${nextRetryCount}/${event.maxRetries}), next attempt in ${delayMs}ms: ${errorMessage}`,
      );
      return 'retry_scheduled';
    });
  }

  /**
   * Lists events newest first, optionally filtered by status, with cursor pagination.
   * Fetches one extra row so the caller can tell whether another page exists.
   */
  async listEvents(params: {
    status?: string | undefined;
    limit: number;
    cursor?: string | undefined;
  }): Promise<OutboxRecord[]> {
    return this.prisma.outboxEvent.findMany({
      where: params.status ? { status: params.status } : {},
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });
  }
}
