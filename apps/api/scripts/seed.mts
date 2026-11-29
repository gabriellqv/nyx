import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { PrismaClient, type Prisma } from '@prisma/client';

/**
 * Local demonstration data.
 *
 * Every balance is produced by a balanced ledger posting, exactly like the API does it, and the
 * script finishes by reconciling every account against the ledger. Running it twice is safe:
 * once the demo customer exists, nothing is written again.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const ids = {
  customers: {
    marina: '6f1c2a4e-8b3d-4c5e-9f10-1a2b3c4d5e01',
    rafael: '6f1c2a4e-8b3d-4c5e-9f10-1a2b3c4d5e02',
    bakery: '6f1c2a4e-8b3d-4c5e-9f10-1a2b3c4d5e03',
  },
  accounts: {
    marinaChecking: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f01',
    marinaSavings: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f02',
    rafaelChecking: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f03',
    bakeryChecking: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f04',
  },
  user: '8b3e4c6a-ad5f-4e7a-b132-3c4d5e6f7a01',
  card: '9c4f5d7b-be6a-4f8b-8243-4d5e6f7a8b01',
} as const;

type Leg = {
  accountId?: string;
  ledgerAccountId?: string;
  entryType: 'debit' | 'credit';
  amount: bigint;
};

if (process.env.NODE_ENV === 'production') {
  console.error('The demonstration seed must not run in production');
  process.exit(1);
}

const demoEmail = (process.env.NYX_DEMO_EMAIL ?? 'cliente@nyx.local').trim().toLowerCase();
const demoPassword = process.env.NYX_DEMO_PASSWORD;
if (!demoPassword || demoPassword.length < 12) {
  console.error('NYX_DEMO_PASSWORD is required and must contain at least 12 characters');
  process.exit(1);
}

const prisma = new PrismaClient();

/**
 * Posts a balanced ledger transaction and applies its effect to customer account balances.
 * Customer accounts are credit-normal: credits increase the balance and debits decrease it.
 */
async function post(
  tx: Prisma.TransactionClient,
  params: {
    description: string;
    referenceType: string;
    referenceId: string;
    createdAt: Date;
    legs: Leg[];
  },
): Promise<string> {
  const transactionId = randomUUID();
  await tx.ledgerTransaction.create({
    data: {
      id: transactionId,
      description: params.description,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      createdAt: params.createdAt,
      entries: {
        create: params.legs.map((leg, index) => ({
          id: randomUUID(),
          accountId: leg.accountId ?? null,
          ledgerAccountId: leg.ledgerAccountId ?? null,
          entryType: leg.entryType,
          amount: leg.amount,
          currency: 'BRL',
          sequenceNumber: index + 1,
          createdAt: params.createdAt,
        })),
      },
    },
  });

  for (const leg of params.legs) {
    if (!leg.accountId) continue;
    const delta = leg.entryType === 'credit' ? leg.amount : -leg.amount;
    await tx.account.update({
      where: { id: leg.accountId },
      data: { balance: { increment: delta }, version: { increment: 1 } },
    });
  }

  return transactionId;
}

async function reconcile(): Promise<void> {
  const accounts = await prisma.$queryRaw<
    Array<{ account_number: string; balance: bigint; ledger_balance: bigint }>
  >`
    SELECT a.account_number, a.balance,
      COALESCE(SUM(CASE WHEN e.entry_type = 'credit' THEN e.amount ELSE -e.amount END), 0)::bigint AS ledger_balance
    FROM accounts a
    LEFT JOIN ledger_entries e ON e.account_id = a.id
    GROUP BY a.id
  `;
  const discrepant = accounts.filter(account => account.balance !== account.ledger_balance);

  const unbalanced = await prisma.$queryRaw<Array<{ currency: string }>>`
    SELECT currency
    FROM ledger_entries
    GROUP BY currency
    HAVING SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE 0 END)
        <> SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE 0 END)
  `;

  if (discrepant.length > 0 || unbalanced.length > 0) {
    throw new Error(
      `Reconciliation failed: ${discrepant.map(account => account.account_number).join(', ')} ${unbalanced
        .map(row => row.currency)
        .join(', ')}`.trim(),
    );
  }
  console.log(`Reconciliation passed for ${accounts.length} accounts.`);
}

async function seed(): Promise<void> {
  const alreadySeeded = await prisma.customer.findUnique({ where: { id: ids.customers.marina } });
  if (alreadySeeded) {
    console.log('Demonstration data already exists; nothing was written.');
    await reconcile();
    return;
  }

  const passwordHash = await bcrypt.hash(demoPassword as string, 12);
  const now = Date.now();
  const at = (daysAgo: number): Date => new Date(now - daysAgo * DAY_MS);

  await prisma.$transaction(
    async tx => {
      const openingFunds = await tx.ledgerAccount.upsert({
        where: { code_currency: { code: 'opening-funds', currency: 'BRL' } },
        create: {
          id: randomUUID(),
          code: 'opening-funds',
          name: 'Opening funds clearing',
          currency: 'BRL',
          accountType: 'asset',
        },
        update: {},
      });
      const merchantSettlement = await tx.ledgerAccount.upsert({
        where: { code_currency: { code: 'merchant-settlement', currency: 'BRL' } },
        create: {
          id: randomUUID(),
          code: 'merchant-settlement',
          name: 'Card merchant settlement',
          currency: 'BRL',
          accountType: 'liability',
        },
        update: {},
      });

      await tx.customer.createMany({
        data: [
          {
            id: ids.customers.marina,
            name: 'Marina Costa',
            email: demoEmail,
            documentNumber: '52998224725',
            status: 'active',
          },
          {
            id: ids.customers.rafael,
            name: 'Rafael Mendes',
            email: 'rafael@nyx.local',
            documentNumber: '11144477735',
            status: 'active',
          },
          {
            id: ids.customers.bakery,
            name: 'Padaria Aurora Ltda',
            email: 'financeiro@padaria-aurora.example.com',
            documentNumber: '11222333000181',
            status: 'active',
          },
        ],
      });

      await tx.user.create({
        data: {
          id: ids.user,
          email: demoEmail,
          name: 'Marina Costa',
          passwordHash,
          role: 'user',
          customerId: ids.customers.marina,
        },
      });

      const accounts = [
        {
          id: ids.accounts.marinaChecking,
          customerId: ids.customers.marina,
          accountNumber: '0001-100001-4',
          type: 'checking',
          opening: 1_250_000n,
        },
        {
          id: ids.accounts.marinaSavings,
          customerId: ids.customers.marina,
          accountNumber: '0001-100002-2',
          type: 'savings',
          opening: 3_000_000n,
        },
        {
          id: ids.accounts.rafaelChecking,
          customerId: ids.customers.rafael,
          accountNumber: '0001-100003-0',
          type: 'checking',
          opening: 480_000n,
        },
        {
          id: ids.accounts.bakeryChecking,
          customerId: ids.customers.bakery,
          accountNumber: '0001-100004-9',
          type: 'checking',
          opening: 2_150_000n,
        },
      ];

      for (const account of accounts) {
        await tx.account.create({
          data: {
            id: account.id,
            customerId: account.customerId,
            accountNumber: account.accountNumber,
            currency: 'BRL',
            type: account.type,
            status: 'active',
            balance: 0n,
            createdAt: at(40),
          },
        });
        await post(tx, {
          description: `Initial deposit for ${account.accountNumber}`,
          referenceType: 'deposit',
          referenceId: account.id,
          createdAt: at(40),
          legs: [
            { ledgerAccountId: openingFunds.id, entryType: 'debit', amount: account.opening },
            { accountId: account.id, entryType: 'credit', amount: account.opening },
          ],
        });
      }

      const transfers = [
        {
          key: 'seed-transfer-001',
          from: ids.accounts.rafaelChecking,
          to: ids.accounts.marinaChecking,
          amount: 85_000n,
          description: 'Divisão do aluguel',
          daysAgo: 21,
        },
        {
          key: 'seed-transfer-002',
          from: ids.accounts.marinaChecking,
          to: ids.accounts.bakeryChecking,
          amount: 4_790n,
          description: 'Pix para Padaria Aurora',
          daysAgo: 9,
        },
        {
          key: 'seed-transfer-003',
          from: ids.accounts.marinaSavings,
          to: ids.accounts.marinaChecking,
          amount: 200_000n,
          description: 'Resgate da reserva',
          daysAgo: 6,
        },
        {
          key: 'seed-transfer-004',
          from: ids.accounts.marinaChecking,
          to: ids.accounts.rafaelChecking,
          amount: 32_500n,
          description: 'Conta de luz',
          daysAgo: 2,
        },
      ];

      for (const transfer of transfers) {
        const transferId = randomUUID();
        const createdAt = at(transfer.daysAgo);
        await post(tx, {
          description: transfer.description,
          referenceType: 'transfer',
          referenceId: transferId,
          createdAt,
          legs: [
            { accountId: transfer.from, entryType: 'debit', amount: transfer.amount },
            { accountId: transfer.to, entryType: 'credit', amount: transfer.amount },
          ],
        });
        await tx.transfer.create({
          data: {
            id: transferId,
            idempotencyKey: transfer.key,
            requestHash: createHash('sha256').update(transfer.key).digest('hex'),
            sourceAccountId: transfer.from,
            destinationAccountId: transfer.to,
            amount: transfer.amount,
            currency: 'BRL',
            status: 'posted',
            description: transfer.description,
            createdAt,
            completedAt: createdAt,
          },
        });
      }

      await tx.pixKey.createMany({
        data: [
          {
            id: randomUUID(),
            accountId: ids.accounts.marinaChecking,
            keyType: 'cpf',
            keyValue: '52998224725',
            status: 'active',
          },
          {
            id: randomUUID(),
            accountId: ids.accounts.marinaChecking,
            keyType: 'email',
            keyValue: demoEmail,
            status: 'active',
          },
          {
            id: randomUUID(),
            accountId: ids.accounts.rafaelChecking,
            keyType: 'cpf',
            keyValue: '11144477735',
            status: 'active',
          },
          {
            id: randomUUID(),
            accountId: ids.accounts.bakeryChecking,
            keyType: 'random',
            keyValue: randomUUID(),
            status: 'active',
          },
        ],
      });

      await tx.card.create({
        data: {
          id: ids.card,
          accountId: ids.accounts.marinaChecking,
          cardNumberMasked: '**** **** **** 4821',
          cardToken: `card_${randomBytes(16).toString('hex')}`,
          holderName: 'MARINA COSTA',
          expirationDate: '11/30',
          type: 'virtual',
          status: 'active',
          dailyLimit: 300_000n,
          createdAt: at(30),
        },
      });

      const purchases = [
        {
          key: 'seed-card-001',
          merchant: 'Mercado Bom Preço',
          category: 'retail',
          amount: 18_740n,
          daysAgo: 12,
        },
        {
          key: 'seed-card-002',
          merchant: 'Restaurante Sabor da Vila',
          category: 'dining',
          amount: 6_350n,
          daysAgo: 5,
        },
        {
          key: 'seed-card-003',
          merchant: 'Companhia Aérea Azul Céu',
          category: 'travel',
          amount: 64_900n,
          daysAgo: 3,
        },
      ];

      for (const purchase of purchases) {
        const cardTransactionId = randomUUID();
        const createdAt = at(purchase.daysAgo);
        const ledgerTransactionId = await post(tx, {
          description: `Card purchase at ${purchase.merchant}`,
          referenceType: 'card_purchase',
          referenceId: cardTransactionId,
          createdAt,
          legs: [
            { accountId: ids.accounts.marinaChecking, entryType: 'debit', amount: purchase.amount },
            {
              ledgerAccountId: merchantSettlement.id,
              entryType: 'credit',
              amount: purchase.amount,
            },
          ],
        });
        await tx.cardTransaction.create({
          data: {
            id: cardTransactionId,
            cardId: ids.card,
            idempotencyKey: purchase.key,
            requestHash: createHash('sha256').update(purchase.key).digest('hex'),
            amount: purchase.amount,
            currency: 'BRL',
            merchantName: purchase.merchant,
            merchantCategory: purchase.category,
            status: 'approved',
            ledgerTransactionId,
            createdAt,
          },
        });
      }
    },
    { timeout: 60_000 },
  );

  console.log(`Demonstration data created. Sign in as ${demoEmail}.`);
  await reconcile();
}

seed()
  .catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
