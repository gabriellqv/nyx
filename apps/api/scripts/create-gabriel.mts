import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { PrismaClient, type Prisma } from '@prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (daysAgo: number): Date => new Date(Date.now() - daysAgo * DAY_MS);

type Leg = {
  accountId?: string;
  ledgerAccountId?: string;
  entryType: 'debit' | 'credit';
  amount: bigint;
};

const prisma = new PrismaClient();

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
      `Reconciliation failed: ${discrepant.map(a => a.account_number).join(', ')} ${unbalanced
        .map(r => r.currency)
        .join(', ')}`.trim(),
    );
  }
  console.log(`Reconciliation passed for ${accounts.length} accounts.`);
}

async function main() {
  const email = (process.env.GABRIEL_EMAIL ?? 'gabriel@nyx.app').trim().toLowerCase();
  const password = process.env.GABRIEL_PASSWORD ?? 'Gabriel2026!#Nyx';
  const name = 'Gabriel Queiroz';
  const documentNumber = '12345678909';
  const phoneNumber = '+5511900000001';

  console.log(`Provisioning complete account for ${name} (${email})...`);

  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    console.log(`User ${email} already exists. Updating password and fictitious test data...`);
    await prisma.user.update({
      where: { email },
      data: {
        passwordHash: await bcrypt.hash(password, 12),
        role: 'admin',
      },
    });
    if (existingUser.customerId) {
      await prisma.customer.update({
        where: { id: existingUser.customerId },
        data: { documentNumber },
      });
      const checking = await prisma.account.findFirst({
        where: { customerId: existingUser.customerId, type: 'checking' },
      });
      if (checking) {
        await prisma.pixKey.deleteMany({
          where: {
            keyValue: { in: ['39281746520', '+5511998765432'] },
          },
        });
        await prisma.pixKey.upsert({
          where: { keyValue: documentNumber },
          create: {
            id: randomUUID(),
            accountId: checking.id,
            keyType: 'cpf',
            keyValue: documentNumber,
            status: 'active',
          },
          update: {},
        });
        await prisma.pixKey.upsert({
          where: { keyValue: phoneNumber },
          create: {
            id: randomUUID(),
            accountId: checking.id,
            keyType: 'phone',
            keyValue: phoneNumber,
            status: 'active',
          },
          update: {},
        });
      }
    }
    console.log(`Password and test data updated for ${email}. Sign in with: ${password}`);
    await reconcile();
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const customerId = randomUUID();
  const userId = randomUUID();
  const checkingAccountId = randomUUID();
  const savingsAccountId = randomUUID();
  const cardId = randomUUID();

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

      // 1. Customer
      await tx.customer.create({
        data: {
          id: customerId,
          name,
          email,
          documentNumber,
          birthDate: new Date('1998-05-15'),
          status: 'active',
          createdAt: at(45),
        },
      });

      // 2. User (Admin + Customer)
      await tx.user.create({
        data: {
          id: userId,
          email,
          name,
          passwordHash,
          role: 'admin',
          customerId,
          createdAt: at(45),
        },
      });

      // 3. Accounts
      // Conta Corrente: R$ 250.000,00
      await tx.account.create({
        data: {
          id: checkingAccountId,
          customerId,
          accountNumber: '0001-200001-0',
          currency: 'BRL',
          type: 'checking',
          status: 'active',
          balance: 0n,
          createdAt: at(45),
        },
      });
      await post(tx, {
        description: 'Initial deposit - Conta Corrente',
        referenceType: 'deposit',
        referenceId: checkingAccountId,
        createdAt: at(45),
        legs: [
          { ledgerAccountId: openingFunds.id, entryType: 'debit', amount: 25_000_000n },
          { accountId: checkingAccountId, entryType: 'credit', amount: 25_000_000n },
        ],
      });

      // Conta Reserva / Tesouraria: R$ 500.000,00
      await tx.account.create({
        data: {
          id: savingsAccountId,
          customerId,
          accountNumber: '0001-200002-8',
          currency: 'BRL',
          type: 'savings',
          status: 'active',
          balance: 0n,
          createdAt: at(45),
        },
      });
      await post(tx, {
        description: 'Initial deposit - Reserva Tesouraria',
        referenceType: 'deposit',
        referenceId: savingsAccountId,
        createdAt: at(45),
        legs: [
          { ledgerAccountId: openingFunds.id, entryType: 'debit', amount: 50_000_000n },
          { accountId: savingsAccountId, entryType: 'credit', amount: 50_000_000n },
        ],
      });

      // 4. Pix Keys
      await tx.pixKey.createMany({
        data: [
          {
            id: randomUUID(),
            accountId: checkingAccountId,
            keyType: 'email',
            keyValue: email,
            status: 'active',
          },
          {
            id: randomUUID(),
            accountId: checkingAccountId,
            keyType: 'cpf',
            keyValue: documentNumber,
            status: 'active',
          },
          {
            id: randomUUID(),
            accountId: checkingAccountId,
            keyType: 'phone',
            keyValue: phoneNumber,
            status: 'active',
          },
          {
            id: randomUUID(),
            accountId: checkingAccountId,
            keyType: 'random',
            keyValue: randomUUID(),
            status: 'active',
          },
        ],
      });

      // 5. Card: NYX EXECUTIVE BLACK
      await tx.card.create({
        data: {
          id: cardId,
          accountId: checkingAccountId,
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

      // Card purchases
      const purchases = [
        {
          key: `gabriel-card-001-${randomUUID().slice(0, 8)}`,
          merchant: 'Amazon Web Services (AWS)',
          category: 'software',
          amount: 489_000n, // R$ 4.890,00
          daysAgo: 10,
        },
        {
          key: `gabriel-card-002-${randomUUID().slice(0, 8)}`,
          merchant: 'Apple Store Brasil',
          category: 'retail',
          amount: 1_299_000n, // R$ 12.990,00
          daysAgo: 7,
        },
        {
          key: `gabriel-card-003-${randomUUID().slice(0, 8)}`,
          merchant: 'Restaurante Fasano Jardins',
          category: 'dining',
          amount: 98_000n, // R$ 980,00
          daysAgo: 4,
        },
        {
          key: `gabriel-card-004-${randomUUID().slice(0, 8)}`,
          merchant: 'LATAM Airlines Executive',
          category: 'travel',
          amount: 345_000n, // R$ 3.450,00
          daysAgo: 2,
        },
      ];

      for (const purchase of purchases) {
        const cardTxId = randomUUID();
        const purchaseDate = at(purchase.daysAgo);
        const ledgerTxId = await post(tx, {
          description: `Card purchase at ${purchase.merchant}`,
          referenceType: 'card_purchase',
          referenceId: cardTxId,
          createdAt: purchaseDate,
          legs: [
            { accountId: checkingAccountId, entryType: 'debit', amount: purchase.amount },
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
            cardId,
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

      // 6. Recent Transfers between distinct accounts
      const transfers = [
        {
          key: `gabriel-transfer-001-${randomUUID().slice(0, 8)}`,
          from: savingsAccountId,
          to: checkingAccountId,
          amount: 5_000_000n, // R$ 50.000,00
          description: 'Resgate de Reserva de Liquidez',
          daysAgo: 14,
        },
        {
          key: `gabriel-transfer-002-${randomUUID().slice(0, 8)}`,
          from: checkingAccountId,
          to: savingsAccountId,
          amount: 10_000_000n, // R$ 100.000,00
          description: 'Aplicação em Reserva Tesouraria',
          daysAgo: 5,
        },
      ];

      for (const transfer of transfers) {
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
    },
    { timeout: 60_000 },
  );

  console.log(`Gabriel account provisioned successfully!`);
  console.log(`Email: ${email}`);
  console.log(`Password: ${password}`);
  console.log(`Role: admin`);
  console.log(`Accounts: Conta Corrente (0001-200001-0), Conta Reserva (0001-200002-8)`);
  console.log(`Cards: NYX EXECUTIVE BLACK (**** 9012)`);
  console.log(`Pix: ${email}, ${documentNumber}, ${phoneNumber}`);

  await reconcile();
}

main()
  .catch(err => {
    console.error('Failed to provision Gabriel account:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
