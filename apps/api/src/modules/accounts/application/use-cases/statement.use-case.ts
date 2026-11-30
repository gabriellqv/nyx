import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  StatementEntry,
  StatementEntryKind,
  StatementPage,
  StatementQuery,
  UserProfile,
} from '@nyx/contracts';
import { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { assertCanReadCustomer } from '../../../auth/application/policies/resource-access.policy';

interface StatementRow {
  id: string;
  transaction_id: string;
  account_sequence: bigint;
  entry_type: 'credit' | 'debit';
  amount: bigint;
  currency: string;
  balance_after: bigint;
  description: string;
  reference_type: string;
  reference_id: string | null;
  posted_at: Date;
  counterparty_account_number: string | null;
  counterparty_name: string | null;
  merchant_name: string | null;
}

const KNOWN_KINDS = new Set<StatementEntryKind>([
  'transfer',
  'reversal',
  'deposit',
  'payment',
  'card_purchase',
  'adjustment',
]);

function maskAccountNumber(accountNumber: string): string {
  return `***-${accountNumber.replace(/\D/g, '').slice(-4)}`;
}

/**
 * Account statement built from the ledger.
 *
 * Entries are ordered by their position in the account history, which the database assigns while
 * the account row is locked. The balance after each entry is stored when the entry is posted, so
 * pages are cheap to read and the running balance follows the order postings were applied.
 */
@Injectable()
export class GetAccountStatementUseCase {
  constructor(private readonly prisma: PrismaService) {}

  async execute(
    accountId: string,
    query: StatementQuery,
    currentUser: UserProfile,
  ): Promise<StatementPage> {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      select: { id: true, customerId: true, accountNumber: true, currency: true, balance: true },
    });
    if (!account) {
      throw new NotFoundException(`Account with id "${accountId}" was not found`);
    }
    assertCanReadCustomer(currentUser, account.customerId);

    const conditions: Prisma.Sql[] = [Prisma.sql`e.account_id = ${accountId}`];
    if (query.cursor) {
      conditions.push(Prisma.sql`e.account_sequence < ${BigInt(query.cursor)}`);
    }
    if (query.direction) {
      conditions.push(Prisma.sql`e.entry_type = ${query.direction}`);
    }
    if (query.from) {
      conditions.push(Prisma.sql`t.created_at >= ${new Date(`${query.from}T00:00:00Z`)}`);
    }
    if (query.to) {
      const endExclusive = new Date(`${query.to}T00:00:00Z`);
      endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
      conditions.push(Prisma.sql`t.created_at < ${endExclusive}`);
    }

    const rows = await this.prisma.$queryRaw<StatementRow[]>`
      SELECT
        e.id,
        e.transaction_id,
        e.account_sequence,
        e.entry_type,
        e.amount,
        e.currency,
        e.balance_after,
        t.description,
        t.reference_type,
        t.reference_id,
        t.created_at AS posted_at,
        other_account.account_number AS counterparty_account_number,
        other_customer.name AS counterparty_name,
        card_transaction.merchant_name
      FROM ledger_entries e
      JOIN ledger_transactions t ON t.id = e.transaction_id
      LEFT JOIN LATERAL (
        SELECT o.account_id
        FROM ledger_entries o
        WHERE o.transaction_id = e.transaction_id
          AND o.account_id IS NOT NULL
          AND o.account_id <> e.account_id
        ORDER BY o.sequence_number
        LIMIT 1
      ) other ON TRUE
      LEFT JOIN accounts other_account ON other_account.id = other.account_id
      LEFT JOIN customers other_customer ON other_customer.id = other_account.customer_id
      LEFT JOIN card_transactions card_transaction
        ON t.reference_type = 'card_purchase' AND card_transaction.id = t.reference_id
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY e.account_sequence DESC
      LIMIT ${query.limit + 1}
    `;

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;

    return {
      accountId: account.id,
      accountNumber: account.accountNumber,
      currency: account.currency,
      balance: account.balance.toString(),
      items: page.map(row => this.toEntry(row)),
      nextCursor: hasMore ? (page.at(-1)?.account_sequence.toString() ?? null) : null,
      hasMore,
    };
  }

  private toEntry(row: StatementRow): StatementEntry {
    const kind = KNOWN_KINDS.has(row.reference_type as StatementEntryKind)
      ? (row.reference_type as StatementEntryKind)
      : 'adjustment';

    let counterparty: StatementEntry['counterparty'] = null;
    if (row.counterparty_name && row.counterparty_account_number) {
      counterparty = {
        name: row.counterparty_name,
        accountNumber: maskAccountNumber(row.counterparty_account_number),
      };
    } else if (row.merchant_name) {
      counterparty = { name: row.merchant_name, accountNumber: null };
    }

    return {
      id: row.id,
      transactionId: row.transaction_id,
      sequence: row.account_sequence.toString(),
      postedAt: row.posted_at.toISOString(),
      kind,
      direction: row.entry_type,
      amount: row.amount.toString(),
      currency: row.currency,
      balanceAfter: row.balance_after.toString(),
      description: row.description,
      referenceId: row.reference_id,
      counterparty,
    };
  }
}
