import { Account } from '../../domain/entities/account.entity';
import type { CursorPage } from '@nyx/contracts';
import type { CursorPagination } from '../../../common/application/cursor-pagination';

export const ACCOUNT_REPOSITORY = Symbol('ACCOUNT_REPOSITORY');

/**
 * Read access to accounts. Balances change only through ledger postings
 * (see LedgerPostingService), never through this repository.
 */
export interface IAccountRepository {
  findById(id: string): Promise<Account | null>;
  findByAccountNumber(accountNumber: string): Promise<Account | null>;
  findByCustomerId(customerId: string, pagination: CursorPagination): Promise<CursorPage<Account>>;
  findAll(pagination: CursorPagination): Promise<CursorPage<Account>>;
}
