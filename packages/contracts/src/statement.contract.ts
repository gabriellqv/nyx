import { z } from 'zod';
import {
  nonNegativeMinorUnitStringSchema,
  positiveMinorUnitStringSchema,
} from './money.contract.js';

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use the YYYY-MM-DD format' })
  .refine(value => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Invalid date');

export const statementEntryKindSchema = z.enum([
  'transfer',
  'reversal',
  'deposit',
  'payment',
  'card_purchase',
  'adjustment',
]);
export type StatementEntryKind = z.infer<typeof statementEntryKindSchema>;

/**
 * Statement filters. Dates are inclusive calendar days in UTC.
 */
export const statementQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z
      .string()
      .regex(/^\d{1,18}$/, { message: 'Invalid cursor' })
      .optional(),
    direction: z.enum(['credit', 'debit']).optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .refine(value => !value.from || !value.to || value.from <= value.to, {
    message: '"from" must not be after "to"',
    path: ['from'],
  });
export type StatementQuery = z.infer<typeof statementQuerySchema>;

export const statementEntrySchema = z.object({
  id: z.string(),
  transactionId: z.string(),
  /** Position of the entry in the account history; increases with every posting. */
  sequence: z.string(),
  postedAt: z.string().datetime(),
  kind: statementEntryKindSchema,
  direction: z.enum(['credit', 'debit']),
  amount: positiveMinorUnitStringSchema,
  currency: z.string().length(3),
  /** Account balance right after this entry was applied. */
  balanceAfter: nonNegativeMinorUnitStringSchema,
  description: z.string(),
  referenceId: z.string().nullable(),
  counterparty: z
    .object({
      name: z.string(),
      accountNumber: z.string().nullable(),
    })
    .nullable(),
});
export type StatementEntry = z.infer<typeof statementEntrySchema>;

export const statementPageSchema = z.object({
  accountId: z.string().uuid(),
  accountNumber: z.string(),
  currency: z.string().length(3),
  balance: nonNegativeMinorUnitStringSchema,
  items: z.array(statementEntrySchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});
export type StatementPage = z.infer<typeof statementPageSchema>;
