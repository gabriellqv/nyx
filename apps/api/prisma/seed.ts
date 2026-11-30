import process from 'node:process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { PrismaClient, type Prisma } from '@prisma/client';

try {
  process.loadEnvFile?.('.env');
} catch {
  try {
    process.loadEnvFile?.('../../.env');
  } catch {
    // Handled by runtime environment variables in CI/production
  }
}

/**
 * Complete demonstration and test seed for NYX.
 *
 * Sets up two primary users for complete peer-to-peer and institutional testing:
 * 1. Gabriel Queiroz (admin role, full access to banking client dashboard and admin reconciliation)
 * 2. Marina Costa (client role, standard banking dashboard with accounts, cards, and Pix)
 *
 * Establishes reciprocal transfers and Pix payments between Gabriel and Marina, realistic card
 * purchases, secondary test counterparties (Rafael Mendes, Padaria Aurora), and validates all
 * balances through double-entry ledger reconciliation.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (daysAgo: number): Date => new Date(Date.now() - daysAgo * DAY_MS);

type Leg = {
  accountId?: string;
  ledgerAccountId?: string;
  entryType: 'debit' | 'credit';
  amount: bigint;
};

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED_PROD !== 'true') {
  console.error('The demonstration seed must not run in production unless ALLOW_SEED_PROD=true');
  process.exit(1);
}

const prisma = new PrismaClient();

const GABRIEL_EMAIL = (process.env.GABRIEL_EMAIL ?? 'gabriel@nyx.app').trim().toLowerCase();
const GABRIEL_PASSWORD = process.env.GABRIEL_PASSWORD ?? 'Gabriel2026!#Nyx';

const MARINA_EMAIL = (process.env.NYX_DEMO_EMAIL ?? 'cliente@nyx.app').trim().toLowerCase();
const MARINA_PASSWORD = process.env.NYX_DEMO_PASSWORD ?? 'NyxClient2026!#Secure';

const ids = {
  customers: {
    gabriel: '54414d13-30ea-4cb4-85e1-e957b9215b18',
    marina: '6f1c2a4e-8b3d-4c5e-9f10-1a2b3c4d5e01',
    rafael: '6f1c2a4e-8b3d-4c5e-9f10-1a2b3c4d5e02',
    bakery: '6f1c2a4e-8b3d-4c5e-9f10-1a2b3c4d5e03',
  },
  accounts: {
    gabrielChecking: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f11',
    gabrielSavings: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f12',
    marinaChecking: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f01',
    marinaSavings: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f02',
    rafaelChecking: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f03',
    bakeryChecking: '7a2d3b5f-9c4e-4d6f-a021-2b3c4d5e6f04',
  },
  cards: {
    gabriel: '9c4f5d7b-be6a-4f8b-8243-4d5e6f7a8b11',
    marina: '9c4f5d7b-be6a-4f8b-8243-4d5e6f7a8b01',
  },
} as const;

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
  console.log('Seeding NYX testing environment with dual user profiles...');

  const gabrielHash = await bcrypt.hash(GABRIEL_PASSWORD, 12);
  const marinaHash = await bcrypt.hash(MARINA_PASSWORD, 12);

  await prisma.$transaction(
    async tx => {
      // 1. Ledger Clearing Accounts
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

      // 2. Customers (100% fictional test data)
      const customersToEnsure = [
        {
          id: ids.customers.gabriel,
          name: 'Gabriel Queiroz',
          email: GABRIEL_EMAIL,
          documentNumber: '12345678909',
          birthDate: new Date('1998-05-15'),
          status: 'active',
        },
        {
          id: ids.customers.marina,
          name: 'Marina Costa',
          email: MARINA_EMAIL,
          documentNumber: '98765432100',
          birthDate: new Date('1994-08-20'),
          status: 'active',
        },
        {
          id: ids.customers.rafael,
          name: 'Rafael Mendes',
          email: 'rafael@nyx.local',
          documentNumber: '11122233396',
          birthDate: new Date('1992-03-10'),
          status: 'active',
        },
        {
          id: ids.customers.bakery,
          name: 'Padaria Aurora Ltda',
          email: 'financeiro@padaria-aurora.example.com',
          documentNumber: '11222333000181',
          birthDate: null,
          status: 'active',
        },
      ];

      for (const customer of customersToEnsure) {
        const existing = await tx.customer.findFirst({
          where: {
            OR: [
              { id: customer.id },
              { email: customer.email },
              ...(customer.email === MARINA_EMAIL ? [{ email: 'cliente@nyx.local' }] : []),
            ],
          },
        });
        if (!existing) {
          await tx.customer.create({
            data: {
              id: customer.id,
              name: customer.name,
              email: customer.email,
              documentNumber: customer.documentNumber,
              birthDate: customer.birthDate,
              status: customer.status,
              createdAt: at(45),
            },
          });
        } else {
          // Always ensure the document and email match strictly fictitious test values
          await tx.customer.update({
            where: { id: existing.id },
            data: {
              documentNumber: customer.documentNumber,
              email: customer.email,
              name: customer.name,
            },
          });
        }
      }

      // Re-fetch resolved customer records by email
      const gabrielCustomer = await tx.customer.findFirstOrThrow({
        where: { email: GABRIEL_EMAIL },
      });
      const marinaCustomer = await tx.customer.findFirstOrThrow({
        where: { email: MARINA_EMAIL },
      });
      const rafaelCustomer = await tx.customer.findFirstOrThrow({
        where: { email: 'rafael@nyx.local' },
      });
      const bakeryCustomer = await tx.customer.findFirstOrThrow({
        where: { email: 'financeiro@padaria-aurora.example.com' },
      });

      // 3. Users
      // User 1: Gabriel Queiroz (Admin)
      const existingGabrielUser = await tx.user.findFirst({
        where: { email: GABRIEL_EMAIL },
      });
      if (existingGabrielUser) {
        await tx.user.update({
          where: { id: existingGabrielUser.id },
          data: {
            passwordHash: gabrielHash,
            role: 'admin',
            customerId: gabrielCustomer.id,
          },
        });
      } else {
        await tx.user.create({
          data: {
            id: randomUUID(),
            email: GABRIEL_EMAIL,
            name: 'Gabriel Queiroz',
            passwordHash: gabrielHash,
            role: 'admin',
            customerId: gabrielCustomer.id,
            createdAt: at(45),
          },
        });
      }

      // User 2: Marina Costa (Cliente)
      const existingMarinaUser = await tx.user.findFirst({
        where: {
          OR: [{ email: MARINA_EMAIL }, { email: 'cliente@nyx.local' }],
        },
      });
      if (existingMarinaUser) {
        await tx.user.update({
          where: { id: existingMarinaUser.id },
          data: {
            email: MARINA_EMAIL,
            passwordHash: marinaHash,
            role: 'user',
            customerId: marinaCustomer.id,
          },
        });
      } else {
        await tx.user.create({
          data: {
            id: randomUUID(),
            email: MARINA_EMAIL,
            name: 'Marina Costa',
            passwordHash: marinaHash,
            role: 'user',
            customerId: marinaCustomer.id,
            createdAt: at(45),
          },
        });
      }

      // Also ensure customer email for Marina is updated if it was cliente@nyx.local
      if (marinaCustomer.email !== MARINA_EMAIL) {
        await tx.customer.update({
          where: { id: marinaCustomer.id },
          data: { email: MARINA_EMAIL },
        });
      }

      // 4. Accounts and Initial Balances
      const accountsToEnsure = [
        {
          id: ids.accounts.gabrielChecking,
          customerId: gabrielCustomer.id,
          accountNumber: '0001-200001-0',
          type: 'checking',
          opening: 25_000_000n, // R$ 250.000,00
          description: 'Initial deposit - Gabriel Checking',
        },
        {
          id: ids.accounts.gabrielSavings,
          customerId: gabrielCustomer.id,
          accountNumber: '0001-200002-8',
          type: 'savings',
          opening: 50_000_000n, // R$ 500.000,00
          description: 'Initial deposit - Gabriel Savings',
        },
        {
          id: ids.accounts.marinaChecking,
          customerId: marinaCustomer.id,
          accountNumber: '0001-100001-4',
          type: 'checking',
          opening: 4_500_000n, // R$ 45.000,00
          description: 'Initial deposit - Marina Checking',
        },
        {
          id: ids.accounts.marinaSavings,
          customerId: marinaCustomer.id,
          accountNumber: '0001-100002-2',
          type: 'savings',
          opening: 8_000_000n, // R$ 80.000,00
          description: 'Initial deposit - Marina Savings',
        },
        {
          id: ids.accounts.rafaelChecking,
          customerId: rafaelCustomer.id,
          accountNumber: '0001-100003-0',
          type: 'checking',
          opening: 1_200_000n, // R$ 12.000,00
          description: 'Initial deposit - Rafael Checking',
        },
        {
          id: ids.accounts.bakeryChecking,
          customerId: bakeryCustomer.id,
          accountNumber: '0001-100004-9',
          type: 'checking',
          opening: 2_500_000n, // R$ 25.000,00
          description: 'Initial deposit - Bakery Checking',
        },
      ];

      const resolvedAccounts = new Map<string, string>();

      for (const item of accountsToEnsure) {
        let account = await tx.account.findUnique({
          where: { accountNumber: item.accountNumber },
        });

        if (!account) {
          account = await tx.account.create({
            data: {
              id: item.id,
              customerId: item.customerId,
              accountNumber: item.accountNumber,
              currency: 'BRL',
              type: item.type,
              status: 'active',
              balance: 0n,
              createdAt: at(45),
            },
          });

          await post(tx, {
            description: item.description,
            referenceType: 'deposit',
            referenceId: account.id,
            createdAt: at(45),
            legs: [
              { ledgerAccountId: openingFunds.id, entryType: 'debit', amount: item.opening },
              { accountId: account.id, entryType: 'credit', amount: item.opening },
            ],
          });
        }

        resolvedAccounts.set(item.accountNumber, account.id);
      }

      const gabrielCheckingId = resolvedAccounts.get('0001-200001-0')!;
      const gabrielSavingsId = resolvedAccounts.get('0001-200002-8')!;
      const marinaCheckingId = resolvedAccounts.get('0001-100001-4')!;
      const marinaSavingsId = resolvedAccounts.get('0001-100002-2')!;
      const rafaelCheckingId = resolvedAccounts.get('0001-100003-0')!;
      const bakeryCheckingId = resolvedAccounts.get('0001-100004-9')!;

      // 5. Pix Keys (100% fictional test data)
      // Purge any legacy non-canonical test keys
      await tx.pixKey.deleteMany({
        where: {
          keyValue: {
            in: ['39281746520', '52998224725', '11144477735', '+5511998765432', '+5511988887777'],
          },
        },
      });

      const pixKeysToEnsure = [
        // Gabriel (100% fictional test data)
        { accountId: gabrielCheckingId, keyType: 'email', keyValue: GABRIEL_EMAIL },
        { accountId: gabrielCheckingId, keyType: 'cpf', keyValue: '12345678909' },
        { accountId: gabrielCheckingId, keyType: 'phone', keyValue: '+5511900000001' },
        // Marina (100% fictional test data)
        { accountId: marinaCheckingId, keyType: 'email', keyValue: MARINA_EMAIL },
        { accountId: marinaCheckingId, keyType: 'cpf', keyValue: '98765432100' },
        { accountId: marinaCheckingId, keyType: 'phone', keyValue: '+5511900000002' },
        // Rafael & Bakery
        { accountId: rafaelCheckingId, keyType: 'cpf', keyValue: '11122233396' },
      ];

      for (const pix of pixKeysToEnsure) {
        const existingKey = await tx.pixKey.findUnique({
          where: { keyValue: pix.keyValue },
        });
        if (!existingKey) {
          await tx.pixKey.create({
            data: {
              id: randomUUID(),
              accountId: pix.accountId,
              keyType: pix.keyType,
              keyValue: pix.keyValue,
              status: 'active',
              createdAt: at(35),
            },
          });
        }
      }

      // Random EVP Keys generated dynamically to avoid static token patterns
      const accountsForRandomKey = [gabrielCheckingId, marinaCheckingId, bakeryCheckingId];
      for (const accountId of accountsForRandomKey) {
        const existingKey = await tx.pixKey.findFirst({
          where: { accountId, keyType: 'random' },
        });
        if (!existingKey) {
          await tx.pixKey.create({
            data: {
              id: randomUUID(),
              accountId,
              keyType: 'random',
              keyValue: randomUUID(),
              status: 'active',
              createdAt: at(35),
            },
          });
        }
      }

      // 6. Cards & Purchases
      // Gabriel Card: NYX EXECUTIVE BLACK
      let gabrielCard = await tx.card.findFirst({
        where: { accountId: gabrielCheckingId },
      });
      if (!gabrielCard) {
        gabrielCard = await tx.card.create({
          data: {
            id: ids.cards.gabriel,
            accountId: gabrielCheckingId,
            cardNumberMasked: '**** **** **** 9012',
            cardToken: `card_${randomBytes(16).toString('hex')}`,
            holderName: 'GABRIEL QUEIROZ',
            expirationDate: '12/30',
            type: 'virtual',
            status: 'active',
            dailyLimit: 5_000_000n, // R$ 50.000,00
            createdAt: at(30),
          },
        });
      }

      // Marina Card: NYX CORPORATE PLATINUM
      let marinaCard = await tx.card.findFirst({
        where: { accountId: marinaCheckingId },
      });
      if (!marinaCard) {
        marinaCard = await tx.card.create({
          data: {
            id: ids.cards.marina,
            accountId: marinaCheckingId,
            cardNumberMasked: '**** **** **** 4821',
            cardToken: `card_${randomBytes(16).toString('hex')}`,
            holderName: 'MARINA COSTA',
            expirationDate: '11/30',
            type: 'virtual',
            status: 'active',
            dailyLimit: 1_500_000n, // R$ 15.000,00
            createdAt: at(30),
          },
        });
      }

      const cardPurchasesToEnsure = [
        // Gabriel card purchases
        {
          cardId: gabrielCard.id,
          accountId: gabrielCheckingId,
          key: 'seed-gabriel-card-aws',
          merchant: 'Amazon Web Services (AWS)',
          category: 'software',
          amount: 489_000n, // R$ 4.890,00
          daysAgo: 10,
        },
        {
          cardId: gabrielCard.id,
          accountId: gabrielCheckingId,
          key: 'seed-gabriel-card-apple',
          merchant: 'Apple Store Brasil',
          category: 'retail',
          amount: 1_299_000n, // R$ 12.990,00
          daysAgo: 7,
        },
        {
          cardId: gabrielCard.id,
          accountId: gabrielCheckingId,
          key: 'seed-gabriel-card-fasano',
          merchant: 'Restaurante Fasano Jardins',
          category: 'dining',
          amount: 98_000n, // R$ 980,00
          daysAgo: 4,
        },
        {
          cardId: gabrielCard.id,
          accountId: gabrielCheckingId,
          key: 'seed-gabriel-card-latam',
          merchant: 'LATAM Airlines Executive',
          category: 'travel',
          amount: 345_000n, // R$ 3.450,00
          daysAgo: 2,
        },
        // Marina card purchases
        {
          cardId: marinaCard.id,
          accountId: marinaCheckingId,
          key: 'seed-marina-card-retail',
          merchant: 'Mercado Bom Preço',
          category: 'retail',
          amount: 18_740n, // R$ 187,40
          daysAgo: 12,
        },
        {
          cardId: marinaCard.id,
          accountId: marinaCheckingId,
          key: 'seed-marina-card-dining',
          merchant: 'Restaurante Sabor da Vila',
          category: 'dining',
          amount: 6_350n, // R$ 63,50
          daysAgo: 5,
        },
        {
          cardId: marinaCard.id,
          accountId: marinaCheckingId,
          key: 'seed-marina-card-travel',
          merchant: 'Companhia Aérea Azul Céu',
          category: 'travel',
          amount: 64_900n, // R$ 649,00
          daysAgo: 3,
        },
      ];

      for (const purchase of cardPurchasesToEnsure) {
        const existingTx = await tx.cardTransaction.findFirst({
          where: { cardId: purchase.cardId, idempotencyKey: purchase.key },
        });
        if (!existingTx) {
          const cardTxId = randomUUID();
          const purchaseDate = at(purchase.daysAgo);
          const ledgerTxId = await post(tx, {
            description: `Card purchase at ${purchase.merchant}`,
            referenceType: 'card_purchase',
            referenceId: cardTxId,
            createdAt: purchaseDate,
            legs: [
              { accountId: purchase.accountId, entryType: 'debit', amount: purchase.amount },
              {
                ledgerAccountId: merchantSettlement.id,
                entryType: 'credit',
                amount: purchase.amount,
              },
            ],
          });

          await tx.cardTransaction.create({
            data: {
              id: cardTxId,
              cardId: purchase.cardId,
              idempotencyKey: purchase.key,
              requestHash: createHash('sha256').update(purchase.key).digest('hex'),
              amount: purchase.amount,
              currency: 'BRL',
              merchantName: purchase.merchant,
              merchantCategory: purchase.category,
              status: 'approved',
              ledgerTransactionId: ledgerTxId,
              createdAt: purchaseDate,
            },
          });
        }
      }

      // 7. Internal Transfers & Inter-User Transactions
      const transfersToEnsure = [
        // Gabriel: Internal liquidity transfer (Reserva -> Checking)
        {
          key: 'seed-xfer-gabriel-reserva-to-cc',
          from: gabrielSavingsId,
          to: gabrielCheckingId,
          amount: 5_000_000n, // R$ 50.000,00
          description: 'Resgate de Reserva de Liquidez',
          daysAgo: 14,
        },
        // Marina: Internal liquidity transfer (Reserva -> Checking)
        {
          key: 'seed-xfer-marina-reserva-to-cc',
          from: marinaSavingsId,
          to: marinaCheckingId,
          amount: 2_000_000n, // R$ 20.000,00
          description: 'Resgate da Reserva',
          daysAgo: 11,
        },
        // Gabriel -> Marina: Pix Consultoria Tech
        {
          key: 'seed-xfer-gabriel-to-marina-001',
          from: gabrielCheckingId,
          to: marinaCheckingId,
          amount: 850_000n, // R$ 8.500,00
          description: 'Pix - Consultoria de Arquitetura Tech',
          daysAgo: 10,
        },
        // Marina -> Padaria Aurora: Pix Café da Manhã
        {
          key: 'seed-xfer-marina-to-bakery-001',
          from: marinaCheckingId,
          to: bakeryCheckingId,
          amount: 14_500n, // R$ 145,00
          description: 'Pix - Padaria Aurora',
          daysAgo: 8,
        },
        // Gabriel: Internal application (Checking -> Reserva)
        {
          key: 'seed-xfer-gabriel-cc-to-reserva',
          from: gabrielCheckingId,
          to: gabrielSavingsId,
          amount: 10_000_000n, // R$ 100.000,00
          description: 'Aplicação em Reserva Tesouraria',
          daysAgo: 7,
        },
        // Marina -> Gabriel: Pix Reembolso Despesas Viagem
        {
          key: 'seed-xfer-marina-to-gabriel-001',
          from: marinaCheckingId,
          to: gabrielCheckingId,
          amount: 185_000n, // R$ 1.850,00
          description: 'Reembolso Despesas Viagem - Marina -> Gabriel',
          daysAgo: 5,
        },
        // Rafael -> Marina: Divisão Aluguel Coworking
        {
          key: 'seed-xfer-rafael-to-marina-001',
          from: rafaelCheckingId,
          to: marinaCheckingId,
          amount: 85_000n, // R$ 850,00
          description: 'Divisão Aluguel Coworking',
          daysAgo: 4,
        },
        // Gabriel -> Rafael: Serviços de Design UI/UX
        {
          key: 'seed-xfer-gabriel-to-rafael-001',
          from: gabrielCheckingId,
          to: rafaelCheckingId,
          amount: 120_000n, // R$ 1.200,00
          description: 'Serviços de Design UI/UX',
          daysAgo: 2,
        },
        // Gabriel -> Marina: Divisão Almoço Executivo
        {
          key: 'seed-xfer-gabriel-to-marina-002',
          from: gabrielCheckingId,
          to: marinaCheckingId,
          amount: 45_000n, // R$ 450,00
          description: 'Divisão Almoço Executivo',
          daysAgo: 1,
        },
      ];

      for (const transfer of transfersToEnsure) {
        const existingXfer = await tx.transfer.findFirst({
          where: { sourceAccountId: transfer.from, idempotencyKey: transfer.key },
        });

        if (!existingXfer) {
          const transferId = randomUUID();
          const transferDate = at(transfer.daysAgo);

          await post(tx, {
            description: transfer.description,
            referenceType: 'transfer',
            referenceId: transferId,
            createdAt: transferDate,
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
              createdAt: transferDate,
              completedAt: transferDate,
            },
          });
        }
      }
    },
    { timeout: 90_000 },
  );

  console.log('Seed completed successfully!');
  console.log(`User 1 (Admin): ${GABRIEL_EMAIL} | Password: ${GABRIEL_PASSWORD}`);
  console.log(`User 2 (Client): ${MARINA_EMAIL} | Password: ${MARINA_PASSWORD}`);
  console.log(
    'Accounts: Gabriel (0001-200001-0, 0001-200002-8), Marina (0001-100001-4, 0001-100002-2)',
  );
  console.log('Inter-user transfers and Pix seeded.');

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
