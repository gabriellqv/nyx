import { randomUUID } from 'node:crypto';
import type { PrismaService } from '../infrastructure/database/prisma.service';

/**
 * Removes every row written by the financial integration suites, in foreign-key order.
 */
export async function resetFinancialData(prisma: PrismaService): Promise<void> {
  await prisma.webhookDelivery.deleteMany();
  await prisma.outboxEvent.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.$executeRaw`TRUNCATE TABLE "card_transactions", "cards", "pix_keys", "ledger_entries", "ledger_transactions"`;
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
 * Creates an account whose opening balance is backed by a balanced ledger posting,
 * so reconciliation holds from the start of every test.
 */
export async function createFundedAccount(
  prisma: PrismaService,
  params: { customerId: string; currency: string; balance: bigint; accountNumber?: string },
): Promise<string> {
  const id = randomUUID();
  const accountNumber = params.accountNumber ?? `ACC-${id.slice(0, 8)}`;

  await prisma.$transaction(async tx => {
    await tx.account.create({
      data: {
        id,
        customerId: params.customerId,
        accountNumber,
        currency: params.currency,
        type: 'checking',
        status: 'active',
        balance: params.balance,
      },
    });

    if (params.balance === 0n) {
      return;
    }

    const openingFunds = await tx.ledgerAccount.upsert({
      where: { code_currency: { code: 'opening-funds', currency: params.currency } },
      create: {
        id: randomUUID(),
        code: 'opening-funds',
        name: 'Opening funds clearing',
        currency: params.currency,
        accountType: 'asset',
      },
      update: {},
    });

    await tx.ledgerTransaction.create({
      data: {
        id: randomUUID(),
        description: `Opening balance for ${accountNumber}`,
        referenceType: 'deposit',
        referenceId: id,
        entries: {
          create: [
            {
              id: randomUUID(),
              ledgerAccountId: openingFunds.id,
              entryType: 'debit',
              amount: params.balance,
              currency: params.currency,
              sequenceNumber: 1,
            },
            {
              id: randomUUID(),
              accountId: id,
              entryType: 'credit',
              amount: params.balance,
              currency: params.currency,
              sequenceNumber: 2,
            },
          ],
        },
      },
    });
  });

  return id;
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
