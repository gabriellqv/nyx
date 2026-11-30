import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { OutboxService, OutboxRecord } from '../outbox/outbox.service';
import { OUTBOX_SETTINGS, type OutboxSettings } from '../outbox/outbox-settings';
import { postWebhookRequest, resolveWebhookTarget } from './webhook-target';
import { decryptWebhookSecret } from './webhook-secret';

export interface DispatchResult {
  endpointId: string;
  deliveryId: string;
  statusCode: number | null;
  status: 'success' | 'failed';
  durationMs: number;
  error?: string | undefined;
}

/**
 * What happened to one claimed event: delivered everywhere, scheduled for another attempt,
 * moved to the dead-letter state, or abandoned because the lease was lost to another dispatcher.
 */
type EventOutcome = 'published' | 'retry_scheduled' | 'dead_lettered' | 'lease_lost';

export interface DispatchBatchResult {
  /** Events claimed in this batch. */
  processedCount: number;
  publishedCount: number;
  /** Events whose attempt failed, whether a retry was scheduled or they were dead-lettered. */
  failedCount: number;
  deadLetteredCount: number;
  results: DispatchResult[];
}

@Injectable()
export class WebhookDispatcher {
  private readonly logger = new Logger(WebhookDispatcher.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outboxService: OutboxService,
    @Inject(OUTBOX_SETTINGS) private readonly settings: OutboxSettings,
  ) {}

  /**
   * Generates a cryptographic HMAC-SHA256 signature for payload verification.
   */
  signPayload(payload: string, secret: string, timestamp: number): string {
    const signaturePayload = `${timestamp}.${payload}`;
    return createHmac('sha256', secret).update(signaturePayload).digest('hex');
  }

  /**
   * Dispatches a single outbox event to all matching webhook subscriber endpoints.
   */
  async dispatchEvent(event: OutboxRecord): Promise<DispatchResult[]> {
    return (await this.deliverEvent(event)).results;
  }

  private async deliverEvent(
    event: OutboxRecord,
  ): Promise<{ outcome: EventOutcome; results: DispatchResult[] }> {
    const workerId = event.lockedBy;
    if (!workerId) {
      return { outcome: 'lease_lost', results: [] };
    }

    const endpoints = await this.prisma.webhookEndpoint.findMany({
      where: {
        status: 'active',
        OR: [{ events: { has: event.eventType } }, { events: { has: '*' } }],
      },
    });

    if (endpoints.length === 0) {
      this.logger.debug(`No webhook subscribers found for event ${event.eventType}`);
      const published = await this.outboxService.markPublished(event.id, workerId);
      return { outcome: published ? 'published' : 'lease_lost', results: [] };
    }

    const results: DispatchResult[] = [];
    let hasFailure = false;

    for (const endpoint of endpoints) {
      const existingDelivery = await this.prisma.webhookDelivery.findUnique({
        where: {
          endpointId_outboxEventId: {
            endpointId: endpoint.id,
            outboxEventId: event.id,
          },
        },
      });
      if (existingDelivery?.status === 'success') {
        continue;
      }

      if (!(await this.outboxService.extendLease(event.id, workerId))) {
        return { outcome: 'lease_lost', results };
      }

      const delivery = await this.prisma.webhookDelivery.upsert({
        where: {
          endpointId_outboxEventId: {
            endpointId: endpoint.id,
            outboxEventId: event.id,
          },
        },
        create: {
          id: randomUUID(),
          endpointId: endpoint.id,
          outboxEventId: event.id,
          status: 'processing',
          attempts: 1,
        },
        update: {
          status: 'processing',
          attempts: { increment: 1 },
          statusCode: null,
          durationMs: null,
          responseBody: null,
        },
      });

      const deliveryId = delivery.id;
      const timestamp = Math.floor(Date.now() / 1000);
      const startTime = Date.now();

      let statusCode: number | null = null;
      let responseBody: string | null;
      let status: 'success' | 'failed';

      try {
        const signature = this.signPayload(
          event.payload,
          decryptWebhookSecret(endpoint.secret),
          timestamp,
        );
        const target = await resolveWebhookTarget(endpoint.url);
        const response = await postWebhookRequest(
          target,
          {
            'Content-Type': 'application/json',
            'X-Nyx-Signature': `t=${timestamp},v1=${signature}`,
            'X-Nyx-Event': event.eventType,
            'X-Nyx-Delivery': deliveryId,
            'X-Nyx-Timestamp': String(timestamp),
          },
          event.payload,
        );

        statusCode = response.statusCode;
        responseBody = response.body.slice(0, 500);
        status = response.statusCode >= 200 && response.statusCode < 300 ? 'success' : 'failed';
      } catch (error) {
        status = 'failed';
        responseBody = error instanceof Error ? error.message : String(error);
      }

      const durationMs = Date.now() - startTime;

      await this.prisma.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          statusCode,
          status,
          durationMs,
          responseBody,
        },
      });

      results.push({
        endpointId: endpoint.id,
        deliveryId,
        statusCode,
        status,
        durationMs,
        error: status === 'failed' ? (responseBody ?? undefined) : undefined,
      });

      if (status === 'failed') {
        hasFailure = true;
      }
    }

    if (hasFailure) {
      const outcome = await this.outboxService.markFailed(
        event.id,
        workerId,
        `One or more webhook deliveries failed for event ${event.id}`,
      );
      return { outcome: outcome ?? 'lease_lost', results };
    }

    const published = await this.outboxService.markPublished(event.id, workerId);
    return { outcome: published ? 'published' : 'lease_lost', results };
  }

  /**
   * Claims one batch of due outbox events and dispatches each to its webhook subscribers.
   * Batch size and lease length come from the outbox settings unless overridden.
   */
  async dispatchPending(
    batchSize: number = this.settings.batchSize,
    workerId: string = randomUUID(),
  ): Promise<DispatchBatchResult> {
    const pendingEvents = await this.outboxService.claimPending(
      batchSize,
      workerId,
      this.settings.leaseMs,
    );
    const batch: DispatchBatchResult = {
      processedCount: pendingEvents.length,
      publishedCount: 0,
      failedCount: 0,
      deadLetteredCount: 0,
      results: [],
    };

    for (const event of pendingEvents) {
      let outcome: EventOutcome;
      try {
        const delivered = await this.deliverEvent(event);
        batch.results.push(...delivered.results);
        outcome = delivered.outcome;
        this.logger.log(
          `Worker ${workerId} dispatched event ${event.id} (${event.eventType}): ${outcome}`,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Worker ${workerId} event ${event.id} dispatch failed: ${message}`);
        outcome =
          (await this.outboxService.markFailed(event.id, workerId, message)) ?? 'lease_lost';
      }

      if (outcome === 'published') {
        batch.publishedCount += 1;
      } else if (outcome === 'retry_scheduled' || outcome === 'dead_lettered') {
        batch.failedCount += 1;
        if (outcome === 'dead_lettered') {
          batch.deadLetteredCount += 1;
        }
      }
    }

    return batch;
  }
}
