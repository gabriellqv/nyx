import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type {
  CardBlockedBy,
  CardCredentialsResponse,
  CardDeclineReason,
  CardResponse,
  CardStatus,
  CardTransactionResponse,
  CardType,
  CreateCardRequest,
  IssuedCardResponse,
  MerchantCategory,
  SimulateCardPurchaseRequest,
  UpdateCardLimitRequest,
  UpdateCardStatusRequest,
  UserProfile,
} from '@nyx/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AuditRequestContext, AuditService } from '../audit/audit.service';
import { OutboxService } from '../outbox/outbox.service';
import { DoubleEntryLedgerService } from '../ledger/domain/services/double-entry.service';
import { LedgerPostingService } from '../ledger/application/ledger-posting.service';
import { Money } from '../common/domain/value-objects/money.vo';
import { hashRequest, isUniqueConstraintError } from '../common/application/request-hash';
import {
  assertCanOperateAccount,
  assertCanReadCustomer,
  resolveCustomerScope,
} from '../auth/application/policies/resource-access.policy';
import {
  deriveCardNumber,
  deriveSecurityCode,
  expirationDateFrom,
  generateCardToken,
  isExpired,
  isSecurityCodeValid,
  maskCardNumber,
} from './card-credentials';

/** Default and maximum daily spending limits, in minor units (R$ 5.000,00 and R$ 50.000,00). */
export const DEFAULT_CARD_DAILY_LIMIT = 500_000n;
export const MAX_CARD_DAILY_LIMIT = 5_000_000n;
/** Cards that are not cancelled, per account. */
export const MAX_OPEN_CARDS_PER_ACCOUNT = 10;
/** Consecutive wrong security codes before the card is blocked. */
export const MAX_CVV_ATTEMPTS = 3;

interface LockedCardRow {
  id: string;
  account_id: string;
  status: string;
  expiration_date: string;
  daily_limit: bigint;
  cvv_failed_attempts: number;
  card_number_masked: string;
}

interface LockedAccountRow {
  id: string;
  customer_id: string;
  balance: bigint;
  currency: string;
  status: string;
}

type CardRecord = Prisma.CardGetPayload<{ include: { account: { select: { currency: true } } } }>;
type CardTransactionRecord = Prisma.CardTransactionGetPayload<object>;

@Injectable()
export class CardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly outboxService: OutboxService,
    private readonly doubleEntryService: DoubleEntryLedgerService,
    private readonly ledgerPosting: LedgerPostingService,
  ) {}

  async createCard(
    dto: CreateCardRequest,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<IssuedCardResponse> {
    const dailyLimit = dto.dailyLimit ? BigInt(dto.dailyLimit) : DEFAULT_CARD_DAILY_LIMIT;
    this.assertDailyLimitWithinPolicy(dailyLimit);

    const cardId = randomUUID();
    const cardToken = generateCardToken();
    const cardNumber = deriveCardNumber(cardId, cardToken);
    const expirationDate = expirationDateFrom(new Date());

    const card = await this.prisma.$transaction(async tx => {
      const [account] = await tx.$queryRaw<LockedAccountRow[]>`
        SELECT id, customer_id, balance, currency, status
        FROM accounts
        WHERE id = ${dto.accountId}
        FOR UPDATE
      `;
      if (!account) {
        throw new NotFoundException(`Account "${dto.accountId}" does not exist`);
      }
      assertCanOperateAccount(currentUser, account.customer_id);
      if (account.status !== 'active') {
        throw new BadRequestException('Cards can only be issued for active accounts');
      }

      const openCards = await tx.card.count({
        where: { accountId: account.id, status: { not: 'cancelled' } },
      });
      if (openCards >= MAX_OPEN_CARDS_PER_ACCOUNT) {
        throw new ConflictException(
          `An account can hold at most ${MAX_OPEN_CARDS_PER_ACCOUNT} cards that are not cancelled`,
        );
      }

      const created = await tx.card.create({
        data: {
          id: cardId,
          accountId: account.id,
          cardNumberMasked: maskCardNumber(cardNumber),
          cardToken,
          holderName: dto.holderName.trim().toUpperCase(),
          expirationDate,
          type: dto.type,
          status: 'active',
          dailyLimit,
        },
        include: { account: { select: { currency: true } } },
      });

      await this.auditService.record(
        {
          ...auditContext,
          actorId: currentUser.id,
          action: 'CARD_ISSUED',
          resourceType: 'card',
          resourceId: created.id,
          details: {
            accountId: created.accountId,
            type: created.type,
            cardNumberMasked: created.cardNumberMasked,
            dailyLimit: created.dailyLimit.toString(),
          },
        },
        tx,
      );

      return created;
    });

    return {
      ...this.toCardResponse(card),
      cardNumber,
      cvv: deriveSecurityCode(card.id, card.expirationDate),
    };
  }

  async listCards(currentUser: UserProfile, accountId?: string): Promise<CardResponse[]> {
    const scope = resolveCustomerScope(currentUser);
    if (scope.kind === 'none') {
      return [];
    }

    const cards = await this.prisma.card.findMany({
      where: {
        ...(accountId ? { accountId } : {}),
        ...(scope.kind === 'customer' ? { account: { customerId: scope.customerId } } : {}),
      },
      include: { account: { select: { currency: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return cards.map(card => this.toCardResponse(card));
  }

  async revealCardCredentials(
    cardId: string,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<CardCredentialsResponse> {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
      select: {
        id: true,
        cardToken: true,
        cardNumberMasked: true,
        expirationDate: true,
        status: true,
        account: { select: { customerId: true } },
      },
    });
    if (!card) {
      throw new NotFoundException(`Card "${cardId}" not found`);
    }
    assertCanOperateAccount(currentUser, card.account.customerId);
    if (card.status === 'cancelled') {
      throw new ConflictException('Cancelled cards cannot reveal credentials');
    }

    await this.auditService.record({
      ...auditContext,
      actorId: currentUser.id,
      action: 'CARD_CREDENTIALS_REVEALED',
      resourceType: 'card',
      resourceId: card.id,
      details: { cardNumberMasked: card.cardNumberMasked },
    });

    return {
      cardNumber: deriveCardNumber(card.id, card.cardToken, card.cardNumberMasked.slice(-4)),
      cvv: deriveSecurityCode(card.id, card.expirationDate),
    };
  }

  async listCardTransactions(
    cardId: string,
    currentUser: UserProfile,
    limit = 50,
  ): Promise<CardTransactionResponse[]> {
    const card = await this.prisma.card.findUnique({
      where: { id: cardId },
      select: { account: { select: { customerId: true } } },
    });
    if (!card) {
      throw new NotFoundException(`Card "${cardId}" not found`);
    }
    assertCanReadCustomer(currentUser, card.account.customerId);

    const transactions = await this.prisma.cardTransaction.findMany({
      where: { cardId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(limit, 1), 100),
    });
    return transactions.map(transaction => this.toTransactionResponse(transaction));
  }

  async updateCardStatus(
    cardId: string,
    dto: UpdateCardStatusRequest,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<CardResponse> {
    return this.prisma.$transaction(async tx => {
      const card = await this.lockCardForUpdate(tx, cardId, currentUser);
      const currentStatus = card.status as CardStatus;
      const currentBlockedBy = card.blockedBy as CardBlockedBy | null;

      if (currentStatus === 'cancelled') {
        throw new ConflictException('Cancelled cards cannot change status');
      }
      if (currentStatus === dto.status) {
        return this.toCardResponse(card);
      }

      let blockedBy: CardBlockedBy | null = null;
      if (dto.status === 'blocked') {
        blockedBy = currentUser.role === 'admin' ? 'operator' : 'customer';
      }
      if (
        dto.status === 'active' &&
        currentUser.role !== 'admin' &&
        currentBlockedBy !== 'customer'
      ) {
        throw new ForbiddenException(
          'This card was blocked by the bank and can only be unblocked by an operator',
        );
      }

      const updated = await tx.card.update({
        where: { id: card.id },
        data: {
          status: dto.status,
          blockedBy,
          ...(dto.status === 'active' ? { cvvFailedAttempts: 0 } : {}),
        },
        include: { account: { select: { currency: true } } },
      });

      await this.auditService.record(
        {
          ...auditContext,
          actorId: currentUser.id,
          action: 'CARD_STATUS_CHANGED',
          resourceType: 'card',
          resourceId: card.id,
          details: { previousStatus: currentStatus, newStatus: dto.status, blockedBy },
        },
        tx,
      );

      return this.toCardResponse(updated);
    });
  }

  async updateCardLimit(
    cardId: string,
    dto: UpdateCardLimitRequest,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<CardResponse> {
    const dailyLimit = BigInt(dto.dailyLimit);
    this.assertDailyLimitWithinPolicy(dailyLimit);

    return this.prisma.$transaction(async tx => {
      const card = await this.lockCardForUpdate(tx, cardId, currentUser);
      if (card.status === 'cancelled') {
        throw new ConflictException('Cancelled cards cannot change limits');
      }

      const updated = await tx.card.update({
        where: { id: card.id },
        data: { dailyLimit },
        include: { account: { select: { currency: true } } },
      });

      await this.auditService.record(
        {
          ...auditContext,
          actorId: currentUser.id,
          action: 'CARD_LIMIT_CHANGED',
          resourceType: 'card',
          resourceId: card.id,
          details: {
            previousDailyLimit: card.dailyLimit.toString(),
            newDailyLimit: dailyLimit.toString(),
          },
        },
        tx,
      );

      return this.toCardResponse(updated);
    });
  }

  /**
   * Authorizes and settles a simulated card purchase.
   *
   * The card row is locked first, then the account row, so purchases on the same card are
   * serialized and the daily limit and balance checks observe committed values. Declines are
   * recorded instead of thrown so that a retry with the same idempotency key replays the same
   * outcome and failed security-code attempts are persisted.
   */
  async simulatePurchase(
    dto: SimulateCardPurchaseRequest,
    currentUser: UserProfile,
    auditContext: AuditRequestContext = {},
  ): Promise<CardTransactionResponse> {
    const requestHash = hashRequest({
      cardId: dto.cardId,
      amount: dto.amount,
      currency: dto.currency,
      merchantName: dto.merchantName,
      merchantCategory: dto.merchantCategory,
    });

    const replay = async (): Promise<CardTransactionResponse | null> => {
      const existing = await this.prisma.cardTransaction.findUnique({
        where: {
          cardId_idempotencyKey: { cardId: dto.cardId, idempotencyKey: dto.idempotencyKey },
        },
        include: { card: { select: { account: { select: { customerId: true } } } } },
      });
      if (!existing) {
        return null;
      }
      assertCanOperateAccount(currentUser, existing.card.account.customerId);
      return this.replayTransaction(existing, requestHash);
    };

    const replayed = await replay();
    if (replayed) {
      return replayed;
    }

    const amount = Money.fromMinorUnits(dto.amount, dto.currency);
    const merchantSettlementId = await this.ledgerPosting.internalAccountId(
      'merchantSettlement',
      amount.currency,
    );

    try {
      return await this.prisma.$transaction(async tx => {
        const [card] = await tx.$queryRaw<LockedCardRow[]>`
          SELECT id, account_id, status, expiration_date, daily_limit, cvv_failed_attempts, card_number_masked
          FROM cards
          WHERE id = ${dto.cardId}
          FOR UPDATE
        `;
        if (!card) {
          throw new NotFoundException(`Card "${dto.cardId}" not found`);
        }

        const [account] = await tx.$queryRaw<LockedAccountRow[]>`
          SELECT id, customer_id, balance, currency, status
          FROM accounts
          WHERE id = ${card.account_id}
          FOR UPDATE
        `;
        if (!account) {
          throw new NotFoundException('Card account not found');
        }
        assertCanOperateAccount(currentUser, account.customer_id);

        const duplicate = await tx.cardTransaction.findUnique({
          where: { cardId_idempotencyKey: { cardId: card.id, idempotencyKey: dto.idempotencyKey } },
        });
        if (duplicate) {
          return this.replayTransaction(duplicate, requestHash);
        }

        const transactionId = randomUUID();
        const declineReason = await this.evaluatePurchase(tx, card, account, dto, amount);

        if (declineReason) {
          const declined = await tx.cardTransaction.create({
            data: {
              id: transactionId,
              cardId: card.id,
              idempotencyKey: dto.idempotencyKey,
              requestHash,
              amount: amount.amount,
              currency: amount.currency,
              merchantName: dto.merchantName,
              merchantCategory: dto.merchantCategory,
              status: 'declined',
              declineReason,
            },
          });
          await this.auditService.record(
            {
              ...auditContext,
              actorId: currentUser.id,
              action: 'CARD_PURCHASE_DECLINED',
              resourceType: 'card_transaction',
              resourceId: declined.id,
              details: {
                cardId: card.id,
                amount: amount.amount.toString(),
                currency: amount.currency,
                declineReason,
              },
            },
            tx,
          );
          return this.toTransactionResponse(declined);
        }

        if (card.cvv_failed_attempts > 0) {
          await tx.card.update({ where: { id: card.id }, data: { cvvFailedAttempts: 0 } });
        }

        // Funds were checked under the account lock; the posting debits the account and the
        // non-negative balance constraint rejects it if that check were ever bypassed.
        const ledgerTransaction = this.doubleEntryService.createTransaction({
          description: `Card purchase at ${dto.merchantName}`,
          referenceType: 'card_purchase',
          referenceId: transactionId,
          entries: [
            { accountId: account.id, entryType: 'debit', amount },
            { ledgerAccountId: merchantSettlementId, entryType: 'credit', amount },
          ],
        });
        await this.ledgerPosting.post(tx, ledgerTransaction);

        const approved = await tx.cardTransaction.create({
          data: {
            id: transactionId,
            cardId: card.id,
            idempotencyKey: dto.idempotencyKey,
            requestHash,
            amount: amount.amount,
            currency: amount.currency,
            merchantName: dto.merchantName,
            merchantCategory: dto.merchantCategory,
            status: 'approved',
            ledgerTransactionId: ledgerTransaction.id,
          },
        });

        await this.outboxService.recordEvent(
          {
            eventType: 'card.purchase.approved',
            aggregateType: 'card_transaction',
            aggregateId: approved.id,
            payload: {
              cardTransactionId: approved.id,
              cardId: card.id,
              accountId: account.id,
              amount: amount.amount.toString(),
              currency: amount.currency,
              merchantName: dto.merchantName,
              merchantCategory: dto.merchantCategory,
              cardNumberMasked: card.card_number_masked,
            },
          },
          tx,
        );

        await this.auditService.record(
          {
            ...auditContext,
            actorId: currentUser.id,
            action: 'CARD_PURCHASE_APPROVED',
            resourceType: 'card_transaction',
            resourceId: approved.id,
            details: {
              cardId: card.id,
              accountId: account.id,
              amount: amount.amount.toString(),
              currency: amount.currency,
              idempotencyKey: dto.idempotencyKey,
            },
          },
          tx,
        );

        return this.toTransactionResponse(approved);
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const raced = await replay();
        if (raced) {
          return raced;
        }
      }
      throw error;
    }
  }

  /**
   * Returns the reason a purchase must be declined, or null when it can be approved.
   * A wrong security code is counted on the card and blocks it after the allowed attempts.
   */
  private async evaluatePurchase(
    tx: Prisma.TransactionClient,
    card: LockedCardRow,
    account: LockedAccountRow,
    dto: SimulateCardPurchaseRequest,
    amount: Money,
  ): Promise<CardDeclineReason | null> {
    if (card.status === 'cancelled') return 'CARD_CANCELLED';
    if (card.status !== 'active') return 'CARD_BLOCKED';

    const now = new Date();
    if (isExpired(card.expiration_date, now)) return 'CARD_EXPIRED';

    if (!isSecurityCodeValid(card.id, card.expiration_date, dto.cvv)) {
      const attempts = card.cvv_failed_attempts + 1;
      const lockCard = attempts >= MAX_CVV_ATTEMPTS;
      await tx.card.update({
        where: { id: card.id },
        data: {
          cvvFailedAttempts: attempts,
          ...(lockCard ? { status: 'blocked', blockedBy: 'security' } : {}),
        },
      });
      return 'INVALID_CVV';
    }

    if (account.status !== 'active') return 'ACCOUNT_INACTIVE';
    if (account.currency !== amount.currency) return 'CURRENCY_NOT_SUPPORTED';

    const startOfDay = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const spentToday = await tx.cardTransaction.aggregate({
      where: { cardId: card.id, status: 'approved', createdAt: { gte: startOfDay } },
      _sum: { amount: true },
    });
    if ((spentToday._sum.amount ?? 0n) + amount.amount > card.daily_limit) {
      return 'DAILY_LIMIT_EXCEEDED';
    }

    if (account.balance < amount.amount) return 'INSUFFICIENT_FUNDS';
    return null;
  }

  private async lockCardForUpdate(
    tx: Prisma.TransactionClient,
    cardId: string,
    currentUser: UserProfile,
  ): Promise<CardRecord & { account: { currency: string; customerId: string } }> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM cards WHERE id = ${cardId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new NotFoundException(`Card "${cardId}" not found`);
    }
    const card = await tx.card.findUniqueOrThrow({
      where: { id: cardId },
      include: { account: { select: { currency: true, customerId: true } } },
    });
    assertCanOperateAccount(currentUser, card.account.customerId);
    return card;
  }

  private replayTransaction(
    record: CardTransactionRecord,
    requestHash: string,
  ): CardTransactionResponse {
    if (record.requestHash !== requestHash) {
      throw new ConflictException(
        'Idempotency key was already used for a purchase with different parameters',
      );
    }
    return this.toTransactionResponse(record);
  }

  private assertDailyLimitWithinPolicy(dailyLimit: bigint): void {
    if (dailyLimit > MAX_CARD_DAILY_LIMIT) {
      throw new BadRequestException(
        `Daily limit cannot exceed ${MAX_CARD_DAILY_LIMIT.toString()} minor units`,
      );
    }
  }

  private toCardResponse(card: CardRecord): CardResponse {
    return {
      id: card.id,
      accountId: card.accountId,
      cardNumberMasked: card.cardNumberMasked,
      holderName: card.holderName,
      expirationDate: card.expirationDate,
      type: card.type as CardType,
      status: card.status as CardStatus,
      blockedBy: card.blockedBy as CardBlockedBy | null,
      dailyLimit: card.dailyLimit.toString(),
      currency: card.account.currency,
      createdAt: card.createdAt.toISOString(),
    };
  }

  private toTransactionResponse(record: CardTransactionRecord): CardTransactionResponse {
    return {
      id: record.id,
      cardId: record.cardId,
      amount: record.amount.toString(),
      currency: record.currency,
      merchantName: record.merchantName,
      merchantCategory: record.merchantCategory as MerchantCategory,
      status: record.status as 'approved' | 'declined',
      declineReason: record.declineReason as CardDeclineReason | null,
      idempotencyKey: record.idempotencyKey,
      createdAt: record.createdAt.toISOString(),
    };
  }
}
