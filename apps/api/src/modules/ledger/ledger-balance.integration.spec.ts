import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AllExceptionsFilter } from '../../common/filters/http-exception.filter';
import { createTestAccessToken } from '../../testing/auth-test-helper';
import {
  createFundedAccount,
  createTestCustomer,
  resetFinancialData,
} from '../../testing/financial-fixtures';

/**
 * Small deterministic pseudo-random generator so the mixed workload is reproducible.
 */
function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

describe('Ledger-driven balances (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let customerId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await resetFinancialData(prisma);
    await prisma.$disconnect();
    await app.close();
  });

  beforeEach(async () => {
    await resetFinancialData(prisma);
    customerId = await createTestCustomer(prisma, {
      name: 'Ledger Customer',
      email: 'ledger@nyx.test',
      documentNumber: '52998224725',
    });
  });

  async function assertLedgerInvariants(): Promise<void> {
    const accounts = await prisma.$queryRaw<
      Array<{ id: string; balance: bigint; ledger_balance: bigint }>
    >`
      SELECT a.id, a.balance,
        COALESCE(SUM(CASE WHEN e.entry_type = 'credit' THEN e.amount ELSE -e.amount END), 0)::bigint
          AS ledger_balance
      FROM accounts a
      LEFT JOIN ledger_entries e ON e.account_id = a.id
      GROUP BY a.id
    `;
    for (const account of accounts) {
      expect({ id: account.id, balance: account.balance }).toEqual({
        id: account.id,
        balance: account.ledger_balance,
      });
      expect(account.balance >= 0n).toBe(true);
    }

    const unbalancedCurrencies = await prisma.$queryRaw<Array<{ currency: string }>>`
      SELECT currency FROM ledger_entries GROUP BY currency
      HAVING SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE -amount END) <> 0
    `;
    expect(unbalancedCurrencies).toEqual([]);
  }

  describe('database rules', () => {
    it('rejects balance changes that do not come from a ledger posting', async () => {
      const accountId = await createFundedAccount(prisma, {
        customerId,
        currency: 'BRL',
        balance: 1_000n,
      });

      await expect(
        prisma.account.update({ where: { id: accountId }, data: { balance: 5_000n } }),
      ).rejects.toThrow();

      const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
      expect(account.balance).toBe(1_000n);
    });

    it('opens accounts with a zero balance', async () => {
      await expect(
        prisma.account.create({
          data: {
            id: randomUUID(),
            customerId,
            accountNumber: 'ACC-NONZERO',
            currency: 'BRL',
            balance: 500n,
          },
        }),
      ).rejects.toThrow();
    });

    it('applies every ledger posting to the account balance', async () => {
      const accountId = await createFundedAccount(prisma, {
        customerId,
        currency: 'BRL',
        balance: 0n,
      });
      const clearing = await prisma.ledgerAccount.create({
        data: {
          id: randomUUID(),
          code: 'test-clearing',
          name: 'Test clearing',
          currency: 'BRL',
          accountType: 'asset',
        },
      });

      await prisma.ledgerTransaction.create({
        data: {
          id: randomUUID(),
          description: 'Direct posting',
          referenceType: 'adjustment',
          entries: {
            create: [
              {
                id: randomUUID(),
                ledgerAccountId: clearing.id,
                entryType: 'debit',
                amount: 700n,
                currency: 'BRL',
                sequenceNumber: 1,
              },
              {
                id: randomUUID(),
                accountId,
                entryType: 'credit',
                amount: 700n,
                currency: 'BRL',
                sequenceNumber: 2,
              },
            ],
          },
        },
      });

      const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId } });
      expect(account.balance).toBe(700n);
    });
  });

  describe('mixed workload', () => {
    it('keeps every balance equal to its ledger under concurrent operations', async () => {
      const random = createRandom(20261130);
      const adminToken = await createTestAccessToken(app, { role: 'admin' });
      const userToken = await createTestAccessToken(app, { role: 'user', customerId });

      const accountIds: string[] = [];
      for (let index = 0; index < 3; index += 1) {
        accountIds.push(
          await createFundedAccount(prisma, { customerId, currency: 'BRL', balance: 50_000n }),
        );
      }
      const pick = (): string => accountIds[Math.floor(random() * accountIds.length)] as string;

      const issued = await request(app.getHttpServer())
        .post('/cards')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ accountId: accountIds[0], holderName: 'LEDGER CUSTOMER', dailyLimit: '5000000' })
        .expect(201);

      const operations: Array<() => Promise<request.Response>> = [];
      for (let index = 0; index < 40; index += 1) {
        const amount = String(1 + Math.floor(random() * 20_000));
        const kind = Math.floor(random() * 4);
        if (kind === 0) {
          const source = pick();
          let destination = pick();
          while (destination === source) destination = pick();
          operations.push(() =>
            request(app.getHttpServer())
              .post('/transfers')
              .set('Authorization', `Bearer ${userToken}`)
              .send({
                sourceAccountId: source,
                destinationAccountId: destination,
                amount,
                currency: 'BRL',
                idempotencyKey: randomUUID(),
              }),
          );
        } else if (kind === 1) {
          const accountId = pick();
          operations.push(() =>
            request(app.getHttpServer())
              .post(`/accounts/${accountId}/deposit`)
              .set('Authorization', `Bearer ${adminToken}`)
              .send({ amount, idempotencyKey: randomUUID() }),
          );
        } else if (kind === 2) {
          const destinationAccountId = pick();
          operations.push(() =>
            request(app.getHttpServer())
              .post('/payments')
              .set('Authorization', `Bearer ${adminToken}`)
              .send({
                destinationAccountId,
                amount,
                currency: 'BRL',
                method: 'pix',
                idempotencyKey: randomUUID(),
              }),
          );
        } else {
          operations.push(() =>
            request(app.getHttpServer())
              .post('/cards/simulate-purchase')
              .set('Authorization', `Bearer ${userToken}`)
              .send({
                cardId: issued.body.id,
                cvv: issued.body.cvv,
                amount,
                currency: 'BRL',
                merchantName: 'Mercado Central',
                merchantCategory: 'retail',
                idempotencyKey: randomUUID(),
              }),
          );
        }
      }

      const responses = await Promise.all(operations.map(operation => operation()));
      expect(responses.every(response => response.status < 500)).toBe(true);

      const posted = await prisma.transfer.findMany({ where: { status: 'posted' }, take: 5 });
      await Promise.all(
        posted.map(transfer =>
          request(app.getHttpServer())
            .post(`/transfers/${transfer.id}/reverse`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ reason: 'Workload reversal', idempotencyKey: randomUUID() }),
        ),
      );

      await assertLedgerInvariants();
    });
  });
});
