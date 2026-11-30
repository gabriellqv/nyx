import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../infrastructure/database/prisma.service';
import { Money } from '../../../common/domain/value-objects/money.vo';
import { LedgerEntry, LedgerEntryType } from '../../domain/entities/ledger-entry.entity';
import {
  LedgerTransaction,
  LedgerReferenceType,
} from '../../domain/entities/ledger-transaction.entity';
import type { ILedgerRepository } from '../../application/ports/ledger.repository';

@Injectable()
export class PrismaLedgerRepository implements ILedgerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findTransactionById(id: string): Promise<LedgerTransaction | null> {
    const record = await this.prisma.ledgerTransaction.findUnique({
      where: { id },
      include: { entries: { orderBy: { sequenceNumber: 'asc' } } },
    });

    if (!record) return null;

    return new LedgerTransaction({
      id: record.id,
      description: record.description,
      referenceType: record.referenceType as LedgerReferenceType,
      referenceId: record.referenceId,
      createdAt: record.createdAt,
      entries: record.entries.map(
        e =>
          new LedgerEntry({
            id: e.id,
            transactionId: e.transactionId,
            accountId: e.accountId,
            ledgerAccountId: e.ledgerAccountId,
            entryType: e.entryType as LedgerEntryType,
            amount: Money.fromMinorUnits(e.amount, e.currency),
            sequenceNumber: e.sequenceNumber,
            createdAt: e.createdAt,
          }),
      ),
    });
  }

  async findEntriesByAccountId(accountId: string): Promise<LedgerEntry[]> {
    const records = await this.prisma.ledgerEntry.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
    });

    return records.map(
      e =>
        new LedgerEntry({
          id: e.id,
          transactionId: e.transactionId,
          accountId: e.accountId,
          ledgerAccountId: e.ledgerAccountId,
          entryType: e.entryType as LedgerEntryType,
          amount: Money.fromMinorUnits(e.amount, e.currency),
          sequenceNumber: e.sequenceNumber,
          createdAt: e.createdAt,
        }),
    );
  }

  async calculateAccountBalance(accountId: string): Promise<{
    totalDebits: bigint;
    totalCredits: bigint;
    netBalance: bigint;
  }> {
    const totals = await this.prisma.ledgerEntry.groupBy({
      by: ['entryType'],
      where: { accountId },
      _sum: { amount: true },
    });

    const totalDebits = totals.find(row => row.entryType === 'debit')?._sum.amount ?? 0n;
    const totalCredits = totals.find(row => row.entryType === 'credit')?._sum.amount ?? 0n;

    // In deposit liability accounting, Credits increase balance, Debits decrease balance
    const netBalance = totalCredits - totalDebits;

    return { totalDebits, totalCredits, netBalance };
  }
}
