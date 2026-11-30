import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import type { LedgerTransaction } from '../domain/entities/ledger-transaction.entity';
import { ensureLedgerAccount, type InternalLedgerAccountType } from './ensure-ledger-account';

/**
 * Internal ledger accounts that offset postings to customer accounts.
 */
export const INTERNAL_LEDGER_ACCOUNTS = {
  openingFunds: { code: 'opening-funds', name: 'Opening funds clearing', accountType: 'asset' },
  cashClearing: {
    code: 'cash-clearing',
    name: 'Manual cash deposit clearing',
    accountType: 'asset',
  },
  paymentClearing: {
    code: 'payment-clearing',
    name: 'Incoming payment clearing',
    accountType: 'asset',
  },
  merchantSettlement: {
    code: 'merchant-settlement',
    name: 'Card merchant settlement',
    accountType: 'liability',
  },
} as const satisfies Record<
  string,
  { code: string; name: string; accountType: InternalLedgerAccountType }
>;

export type InternalLedgerAccount = keyof typeof INTERNAL_LEDGER_ACCOUNTS;

/**
 * The single write path to the ledger.
 *
 * Customer account balances are never updated by application code: the database applies each
 * ledger entry to its account when the entry is inserted, and rejects any other balance change.
 * Callers lock the accounts involved and validate funds before posting; the non-negative balance
 * constraint is the last line of defense.
 */
@Injectable()
export class LedgerPostingService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns the id of an internal ledger account for a currency, creating it on first use.
   * Call it before opening the posting transaction so concurrent first-time postings cannot
   * abort each other on the unique (code, currency) constraint.
   */
  internalAccountId(account: InternalLedgerAccount, currency: string): Promise<string> {
    return ensureLedgerAccount(this.prisma, {
      ...INTERNAL_LEDGER_ACCOUNTS[account],
      currency,
    });
  }

  /**
   * Persists a balanced ledger transaction inside the caller's database transaction.
   */
  async post(tx: Prisma.TransactionClient, transaction: LedgerTransaction): Promise<void> {
    await tx.ledgerTransaction.create({
      data: {
        id: transaction.id,
        description: transaction.description,
        referenceType: transaction.referenceType,
        referenceId: transaction.referenceId,
        createdAt: transaction.createdAt,
        entries: {
          create: transaction.entries.map(entry => ({
            id: entry.id,
            accountId: entry.accountId,
            ledgerAccountId: entry.ledgerAccountId,
            entryType: entry.entryType,
            amount: entry.amount.amount,
            currency: entry.amount.currency,
            sequenceNumber: entry.sequenceNumber,
            createdAt: entry.createdAt,
          })),
        },
      },
    });
  }
}
