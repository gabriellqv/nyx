import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  OutboxEventListQuery,
  OutboxEventPageResponse,
  OutboxEventResponse,
  OutboxEventStatus,
} from '@nyx/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AuditService, type AuditRequestContext } from '../audit/audit.service';
import { OutboxService, type OutboxRecord } from '../outbox/outbox.service';
import { makeCursorPage } from '../common/application/cursor-pagination';

function toResponse(event: OutboxRecord): OutboxEventResponse {
  return {
    id: event.id,
    eventType: event.eventType,
    aggregateType: event.aggregateType,
    aggregateId: event.aggregateId,
    status: event.status as OutboxEventStatus,
    attempts: event.retryCount,
    maxAttempts: event.maxRetries,
    nextRetryAt: event.nextRetryAt.toISOString(),
    lastError: event.errorMessage,
    createdAt: event.createdAt.toISOString(),
    processedAt: event.processedAt?.toISOString() ?? null,
  };
}

/**
 * Administrative view of the outbox: inspect events and requeue dead-lettered ones.
 */
@Injectable()
export class OutboxEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outboxService: OutboxService,
    private readonly auditService: AuditService,
  ) {}

  async list(query: OutboxEventListQuery): Promise<OutboxEventPageResponse> {
    const records = await this.outboxService.listEvents(query);
    const page = makeCursorPage(records, query.limit);
    return { ...page, items: page.items.map(toResponse) };
  }

  /**
   * Moves a `failed` event back to `pending` with a fresh attempt budget. Endpoints that already
   * received the event successfully are skipped by the dispatcher, so only the failed ones are
   * retried.
   */
  async requeue(id: string, auditContext: AuditRequestContext): Promise<OutboxEventResponse> {
    return this.prisma.$transaction(async tx => {
      const event = await tx.outboxEvent.findUnique({ where: { id } });
      if (!event) {
        throw new NotFoundException(`Outbox event ${id} not found`);
      }

      const requeued = await tx.outboxEvent.updateMany({
        where: { id, status: 'failed' },
        data: {
          status: 'pending',
          retryCount: 0,
          nextRetryAt: new Date(),
          errorMessage: null,
          lockedAt: null,
          lockedBy: null,
        },
      });
      if (requeued.count !== 1) {
        throw new ConflictException(
          `Outbox event ${id} is ${event.status}; only failed events can be requeued`,
        );
      }

      await this.auditService.record(
        {
          ...auditContext,
          action: 'OUTBOX_EVENT_REQUEUED',
          resourceType: 'outbox_event',
          resourceId: id,
          details: {
            eventType: event.eventType,
            aggregateType: event.aggregateType,
            aggregateId: event.aggregateId,
            previousAttempts: event.retryCount,
            previousError: event.errorMessage,
          },
        },
        tx,
      );

      return toResponse(await tx.outboxEvent.findUniqueOrThrow({ where: { id } }));
    });
  }
}
