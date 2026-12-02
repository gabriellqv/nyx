import { z } from 'zod';
import { positiveMinorUnitInputSchema, positiveMinorUnitStringSchema } from './money.contract.js';

export const cardStatusSchema = z.enum(['active', 'blocked', 'cancelled']);
export type CardStatus = z.infer<typeof cardStatusSchema>;

export const cardTypeSchema = z.enum(['virtual', 'physical']);
export type CardType = z.infer<typeof cardTypeSchema>;

/**
 * Who placed a card on hold. Customers can lift their own blocks only.
 */
export const cardBlockedBySchema = z.enum(['customer', 'operator', 'security']);
export type CardBlockedBy = z.infer<typeof cardBlockedBySchema>;

export const merchantCategorySchema = z.enum([
  'software',
  'dining',
  'travel',
  'retail',
  'services',
]);
export type MerchantCategory = z.infer<typeof merchantCategorySchema>;

export const cardDeclineReasonSchema = z.enum([
  'CARD_BLOCKED',
  'CARD_CANCELLED',
  'CARD_EXPIRED',
  'INVALID_CVV',
  'ACCOUNT_INACTIVE',
  'CURRENCY_NOT_SUPPORTED',
  'DAILY_LIMIT_EXCEEDED',
  'INSUFFICIENT_FUNDS',
]);
export type CardDeclineReason = z.infer<typeof cardDeclineReasonSchema>;

const idempotencyKeySchema = z
  .string()
  .min(1, { message: 'Idempotency key is required' })
  .max(128, { message: 'Idempotency key must not exceed 128 characters' });

export const createCardSchema = z.object({
  accountId: z.string().uuid({ message: 'Account ID must be a valid UUID' }),
  holderName: z
    .string()
    .trim()
    .min(3)
    .max(26, { message: 'Holder name must fit the 26 characters printed on a card' }),
  type: cardTypeSchema.default('virtual'),
  dailyLimit: positiveMinorUnitInputSchema.optional(),
});
export type CreateCardRequest = z.infer<typeof createCardSchema>;

export const cardResponseSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  cardNumberMasked: z.string(),
  holderName: z.string(),
  expirationDate: z.string(),
  type: cardTypeSchema,
  status: cardStatusSchema,
  blockedBy: cardBlockedBySchema.nullable(),
  dailyLimit: positiveMinorUnitStringSchema,
  currency: z.string().length(3),
  createdAt: z.string().datetime(),
});
export type CardResponse = z.infer<typeof cardResponseSchema>;

export const cardCredentialsResponseSchema = z.object({
  cardNumber: z.string().regex(/^\d{16}$/),
  cvv: z.string().regex(/^\d{3}$/),
});
export type CardCredentialsResponse = z.infer<typeof cardCredentialsResponseSchema>;

/**
 * Returned at issuance and on-demand via the authenticated credentials reveal endpoint.
 */
export const issuedCardResponseSchema = cardResponseSchema.merge(cardCredentialsResponseSchema);
export type IssuedCardResponse = z.infer<typeof issuedCardResponseSchema>;

export const updateCardStatusSchema = z.object({
  status: cardStatusSchema,
});
export type UpdateCardStatusRequest = z.infer<typeof updateCardStatusSchema>;

export const updateCardLimitSchema = z.object({
  dailyLimit: positiveMinorUnitInputSchema,
});
export type UpdateCardLimitRequest = z.infer<typeof updateCardLimitSchema>;

export const simulateCardPurchaseSchema = z.object({
  cardId: z.string().uuid({ message: 'Card ID must be a valid UUID' }),
  amount: positiveMinorUnitInputSchema,
  currency: z
    .string()
    .length(3, { message: 'Currency must be an ISO 4217 three-letter code' })
    .toUpperCase(),
  merchantName: z.string().trim().min(2).max(100),
  merchantCategory: merchantCategorySchema.default('software'),
  cvv: z.string().regex(/^\d{3}$/, { message: 'CVV must be 3 digits' }),
  idempotencyKey: idempotencyKeySchema,
});
export type SimulateCardPurchaseRequest = z.infer<typeof simulateCardPurchaseSchema>;

export const cardTransactionResponseSchema = z.object({
  id: z.string().uuid(),
  cardId: z.string().uuid(),
  amount: positiveMinorUnitStringSchema,
  currency: z.string().length(3),
  merchantName: z.string(),
  merchantCategory: merchantCategorySchema,
  status: z.enum(['approved', 'declined']),
  declineReason: cardDeclineReasonSchema.nullable(),
  idempotencyKey: z.string(),
  createdAt: z.string().datetime(),
});
export type CardTransactionResponse = z.infer<typeof cardTransactionResponseSchema>;
