import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../infrastructure/database/prisma.service';
import { ensureLedgerAccount } from '../modules/ledger/application/ensure-ledger-account';

/**
 * Removes every row written by the financial integration suites, in foreign-key order.
 */
export async function resetFinancialData(prisma: PrismaService): Promise<void> {
  await prisma.webhookDelivery.deleteMany();
  await prisma.outboxEvent.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.$executeRaw`TRUNCATE TABLE "card_transactions", "cards", "pix_keys", "ledger_entries", "ledger_transactions", "ledger_accounts"`;
  await prisma.transferReversal.deleteMany();
  await prisma.deposit.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.transfer.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany();
  await prisma.customer.deleteMany();
}

export async function createTestCustomer(
  prisma: PrismaService,
  params: { name: string; email: string; documentNumber: string },
): Promise<string> {
  const id = randomUUID();
  await prisma.customer.create({
    data: { id, ...params, status: 'active' },
  });
  return id;
}

/**
 * Credits an account through a balanced ledger posting against the opening-funds account.
 * The database applies the posting to the account balance.
 */
export async function fundAccount(
  prisma: PrismaService,
  params: { accountId: string; currency: string; amount: bigint },
): Promise<void> {
  if (params.amount === 0n) {
    return;
  }
  const openingFundsId = await ensureLedgerAccount(prisma, {
    code: 'opening-funds',
    name: 'Opening funds clearing',
    currency: params.currency,
    accountType: 'asset',
  });

  await prisma.ledgerTransaction.create({
    data: {
      id: randomUUID(),
      description: 'Test funding',
      referenceType: 'deposit',
      referenceId: params.accountId,
      entries: {
        create: [
          {
            id: randomUUID(),
            ledgerAccountId: openingFundsId,
            entryType: 'debit',
            amount: params.amount,
            currency: params.currency,
            sequenceNumber: 1,
          },
          {
            id: randomUUID(),
            accountId: params.accountId,
            entryType: 'credit',
            amount: params.amount,
            currency: params.currency,
            sequenceNumber: 2,
          },
        ],
      },
    },
  });
}

/**
 * Opens an account with a zero balance and funds it through the ledger, so reconciliation holds
 * from the start of every test.
 */
export async function createFundedAccount(
  prisma: PrismaService,
  params: {
    customerId: string;
    currency: string;
    balance: bigint;
    accountNumber?: string;
    id?: string;
  },
): Promise<string> {
  const id = params.id ?? randomUUID();
  await prisma.account.create({
    data: {
      id,
      customerId: params.customerId,
      accountNumber: params.accountNumber ?? `ACC-${id.slice(0, 8)}`,
      currency: params.currency,
      type: 'checking',
      status: 'active',
      balance: 0n,
    },
  });
  await fundAccount(prisma, { accountId: id, currency: params.currency, amount: params.balance });
  return id;
}

/**
 * Overwrites a balance without a ledger posting, bypassing the database guard. Only for tests that
 * simulate a corrupted projection, such as reconciliation discrepancy detection.
 */
export async function corruptBalanceForTest(
  prisma: PrismaService,
  accountId: string,
  balance: bigint,
): Promise<void> {
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT set_config('nyx.ledger_posting', 'on', true)`;
    await tx.$executeRaw`UPDATE accounts SET balance = ${balance} WHERE id = ${accountId}`;
  });
}

/**
 * Returns credits minus debits posted to a customer account.
 */
export async function ledgerBalance(prisma: PrismaService, accountId: string): Promise<bigint> {
  const rows = await prisma.$queryRaw<Array<{ balance: bigint | null }>>`
    SELECT COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE -amount END), 0)::bigint AS balance
    FROM ledger_entries
    WHERE account_id = ${accountId}
  `;
  return rows[0]?.balance ?? 0n;
}
