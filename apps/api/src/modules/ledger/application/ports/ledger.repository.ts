import { LedgerTransaction } from '../../domain/entities/ledger-transaction.entity';
import { LedgerEntry } from '../../domain/entities/ledger-entry.entity';

export const LEDGER_REPOSITORY = Symbol('LEDGER_REPOSITORY');

/**
 * Read access to the ledger. Writes go through LedgerPostingService.
 */
export interface ILedgerRepository {
  findTransactionById(id: string): Promise<LedgerTransaction | null>;
  findEntriesByAccountId(accountId: string): Promise<LedgerEntry[]>;
  calculateAccountBalance(accountId: string): Promise<{
    totalDebits: bigint;
    totalCredits: bigint;
    netBalance: bigint;
  }>;
}
