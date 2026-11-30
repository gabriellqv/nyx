import { z } from 'zod';
import { cursorPageResponseSchema, cursorPaginationSchema } from './pagination.contract';

/**
 * Lifecycle of a transactional outbox event. `failed` is the dead-letter state: the event used
 * its whole attempt budget and is only dispatched again after an administrator requeues it.
 */
export const outboxEventStatusSchema = z.enum(['pending', 'processing', 'published', 'failed']);
export type OutboxEventStatus = z.infer<typeof outboxEventStatusSchema>;

/**
 * Query parameters for listing outbox events.
 */
export const outboxEventListQuerySchema = cursorPaginationSchema.extend({
  status: outboxEventStatusSchema.optional(),
});
export type OutboxEventListQuery = z.infer<typeof outboxEventListQuerySchema>;

/**
 * An outbox event as seen by administrators. The payload is not included.
 */
export const outboxEventResponseSchema = z.object({
  id: z.string().uuid(),
  eventType: z.string(),
  aggregateType: z.string(),
  aggregateId: z.string(),
  status: outboxEventStatusSchema,
  attempts: z.number().int(),
  maxAttempts: z.number().int(),
  nextRetryAt: z.string().datetime(),
  lastError: z.string().nullable(),
  createdAt: z.string().datetime(),
  processedAt: z.string().datetime().nullable(),
});
export type OutboxEventResponse = z.infer<typeof outboxEventResponseSchema>;

export const outboxEventPageResponseSchema = cursorPageResponseSchema(outboxEventResponseSchema);
export type OutboxEventPageResponse = z.infer<typeof outboxEventPageResponseSchema>;
