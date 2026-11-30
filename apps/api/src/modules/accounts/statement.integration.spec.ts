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

interface StatementItem {
  id: string;
  sequence: string;
  kind: string;
  direction: 'credit' | 'debit';
  amount: string;
  balanceAfter: string;
  description: string;
  counterparty: { name: string; accountNumber: string | null } | null;
}

describe('Account statement (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let customerAId: string;
  let customerBId: string;
  let accountAId: string;
  let accountBId: string;
  let tokenA: string;
  let tokenB: string;
  let adminToken: string;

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
    customerAId = await createTestCustomer(prisma, {
      name: 'Ana Souza',
      email: 'ana@nyx.test',
      documentNumber: '52998224725',
    });
    customerBId = await createTestCustomer(prisma, {
      name: 'Bruno Lima',
      email: 'bruno@nyx.test',
      documentNumber: '11144477735',
    });
    accountAId = await createFundedAccount(prisma, {
      customerId: customerAId,
      currency: 'BRL',
      balance: 10_000n,
      accountNumber: '0001-111111-1',
    });
    accountBId = await createFundedAccount(prisma, {
      customerId: customerBId,
      currency: 'BRL',
      balance: 10_000n,
      accountNumber: '0001-222222-2',
    });
    tokenA = await createTestAccessToken(app, { role: 'user', customerId: customerAId });
    tokenB = await createTestAccessToken(app, { role: 'user', customerId: customerBId });
    adminToken = await createTestAccessToken(app, { role: 'admin' });
  });

  function statement(token: string, accountId: string, query: Record<string, string> = {}) {
    return request(app.getHttpServer())
      .get(`/accounts/${accountId}/statement`)
      .query(query)
      .set('Authorization', `Bearer ${token}`);
  }

  function transfer(token: string, source: string, destination: string, amount: string) {
    return request(app.getHttpServer())
      .post('/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        sourceAccountId: source,
        destinationAccountId: destination,
        amount,
        currency: 'BRL',
        idempotencyKey: randomUUID(),
      });
  }

  it('lists every movement newest first with the balance after each one', async () => {
    await transfer(tokenA, accountAId, accountBId, '2500').expect(201);
    await request(app.getHttpServer())
      .post(`/accounts/${accountAId}/deposit`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: '1000', idempotencyKey: randomUUID() })
      .expect(200);
    const card = await request(app.getHttpServer())
      .post('/cards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ accountId: accountAId, holderName: 'ANA SOUZA' })
      .expect(201);
    await request(app.getHttpServer())
      .post('/cards/simulate-purchase')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        cardId: card.body.id,
        cvv: card.body.cvv,
        amount: '500',
        currency: 'BRL',
        merchantName: 'Padaria Central',
        merchantCategory: 'dining',
        idempotencyKey: randomUUID(),
      })
      .expect(200);

    const response = await statement(tokenA, accountAId).expect(200);
    const items = response.body.items as StatementItem[];

    expect(response.body.balance).toBe('8000');
    expect(items.map(item => [item.kind, item.direction, item.amount, item.balanceAfter])).toEqual([
      ['card_purchase', 'debit', '500', '8000'],
      ['deposit', 'credit', '1000', '8500'],
      ['transfer', 'debit', '2500', '7500'],
      ['deposit', 'credit', '10000', '10000'],
    ]);
    expect(items[0]?.counterparty).toEqual({ name: 'Padaria Central', accountNumber: null });
    expect(items[2]?.counterparty).toEqual({ name: 'Bruno Lima', accountNumber: '***-2222' });

    const receiver = await statement(tokenB, accountBId).expect(200);
    expect((receiver.body.items as StatementItem[])[0]).toMatchObject({
      kind: 'transfer',
      direction: 'credit',
      amount: '2500',
      balanceAfter: '12500',
      counterparty: { name: 'Ana Souza', accountNumber: '***-1111' },
    });
  });

  it('pages through the statement with a cursor', async () => {
    for (const amount of ['100', '200', '300']) {
      await transfer(tokenA, accountAId, accountBId, amount).expect(201);
    }

    const first = await statement(tokenA, accountAId, { limit: '2' }).expect(200);
    expect(first.body.items).toHaveLength(2);
    expect(first.body.hasMore).toBe(true);

    const second = await statement(tokenA, accountAId, {
      limit: '2',
      cursor: first.body.nextCursor,
    }).expect(200);
    expect(second.body.items).toHaveLength(2);
    expect(second.body.hasMore).toBe(false);

    const ids = [...first.body.items, ...second.body.items].map((item: StatementItem) => item.id);
    expect(new Set(ids).size).toBe(4);
  });

  it('filters by direction and period', async () => {
    await transfer(tokenA, accountAId, accountBId, '700').expect(201);

    const debits = await statement(tokenA, accountAId, { direction: 'debit' }).expect(200);
    expect((debits.body.items as StatementItem[]).every(item => item.direction === 'debit')).toBe(
      true,
    );
    expect(debits.body.items).toHaveLength(1);

    const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const empty = await statement(tokenA, accountAId, { from: future }).expect(200);
    expect(empty.body.items).toEqual([]);

    await statement(tokenA, accountAId, { from: 'yesterday' }).expect(400);
  });

  it('shows statements only to the account holder and staff', async () => {
    await statement(tokenB, accountAId).expect(403);
    const auditorToken = await createTestAccessToken(app, { role: 'auditor' });
    await statement(auditorToken, accountAId).expect(200);
    await statement(adminToken, randomUUID()).expect(404);
  });

  it('records balances in the order postings were applied, even under concurrency', async () => {
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        index % 2 === 0
          ? transfer(tokenA, accountAId, accountBId, String(300 + index))
          : transfer(tokenB, accountBId, accountAId, String(200 + index)),
      ),
    );
    expect(responses.every(response => response.status === 201)).toBe(true);

    const items: StatementItem[] = [];
    let cursor: string | undefined;
    do {
      const page = await statement(tokenA, accountAId, {
        limit: '100',
        ...(cursor ? { cursor } : {}),
      }).expect(200);
      items.push(...page.body.items);
      cursor = page.body.hasMore ? page.body.nextCursor : undefined;
    } while (cursor);

    const chronological = [...items].reverse();
    let running = 0n;
    for (const item of chronological) {
      running += item.direction === 'credit' ? BigInt(item.amount) : -BigInt(item.amount);
      expect(item.balanceAfter).toBe(running.toString());
      expect(running >= 0n).toBe(true);
    }
    const account = await prisma.account.findUniqueOrThrow({ where: { id: accountAId } });
    expect(running).toBe(account.balance);
  });

  it('stamps each customer-account entry with its sequence and resulting balance', async () => {
    await transfer(tokenA, accountAId, accountBId, '1234').expect(201);

    const rows = await prisma.$queryRaw<
      Array<{ account_sequence: bigint | null; balance_after: bigint | null }>
    >`
      SELECT account_sequence, balance_after FROM ledger_entries
      WHERE account_id = ${accountAId}
      ORDER BY account_sequence
    `;
    expect(rows.map(row => [row.account_sequence, row.balance_after])).toEqual([
      [1n, 10_000n],
      [2n, 8_766n],
    ]);
  });
});
