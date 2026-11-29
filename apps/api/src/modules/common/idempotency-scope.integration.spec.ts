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

describe('Idempotency scope and domain constraints (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let customerAId: string;
  let customerBId: string;
  let accountA1Id: string;
  let accountA2Id: string;
  let accountB1Id: string;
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
    accountA1Id = await createFundedAccount(prisma, {
      customerId: customerAId,
      currency: 'BRL',
      balance: 100_000n,
    });
    accountA2Id = await createFundedAccount(prisma, {
      customerId: customerAId,
      currency: 'BRL',
      balance: 100_000n,
    });
    accountB1Id = await createFundedAccount(prisma, {
      customerId: customerBId,
      currency: 'BRL',
      balance: 100_000n,
    });

    tokenA = await createTestAccessToken(app, { role: 'user', customerId: customerAId });
    tokenB = await createTestAccessToken(app, { role: 'user', customerId: customerBId });
    adminToken = await createTestAccessToken(app, { role: 'admin' });
  });

  function transfer(token: string, body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post('/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ currency: 'BRL', ...body });
  }

  describe('idempotency keys are scoped to the account they act on', () => {
    it('lets two customers use the same transfer key independently', async () => {
      const idempotencyKey = 'checkout-1';

      const fromA = await transfer(tokenA, {
        sourceAccountId: accountA1Id,
        destinationAccountId: accountB1Id,
        amount: '1000',
        idempotencyKey,
      }).expect(201);
      const fromB = await transfer(tokenB, {
        sourceAccountId: accountB1Id,
        destinationAccountId: accountA1Id,
        amount: '2500',
        idempotencyKey,
      }).expect(201);

      expect(fromB.body.id).not.toBe(fromA.body.id);
      expect(await prisma.transfer.count()).toBe(2);
    });

    it('still replays and rejects reuse within the same source account', async () => {
      const body = {
        sourceAccountId: accountA1Id,
        destinationAccountId: accountB1Id,
        amount: '1000',
        idempotencyKey: 'checkout-2',
      };

      const first = await transfer(tokenA, body).expect(201);
      const replay = await transfer(tokenA, body).expect(201);
      expect(replay.body.id).toBe(first.body.id);

      await transfer(tokenA, { ...body, amount: '9999' }).expect(409);
    });

    it('treats the same key on another source account as a new transfer', async () => {
      await transfer(tokenA, {
        sourceAccountId: accountA1Id,
        destinationAccountId: accountB1Id,
        amount: '1000',
        idempotencyKey: 'checkout-3',
      }).expect(201);
      await transfer(tokenA, {
        sourceAccountId: accountA2Id,
        destinationAccountId: accountB1Id,
        amount: '1000',
        idempotencyKey: 'checkout-3',
      }).expect(201);

      const accountB = await prisma.account.findUniqueOrThrow({ where: { id: accountB1Id } });
      expect(accountB.balance).toBe(102_000n);
    });

    it('scopes deposit keys to the deposited account', async () => {
      for (const accountId of [accountA1Id, accountB1Id]) {
        await request(app.getHttpServer())
          .post(`/accounts/${accountId}/deposit`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ amount: '500', idempotencyKey: 'deposit-1' })
          .expect(200);
      }

      expect(await prisma.deposit.count()).toBe(2);
    });

    it('scopes payment keys to the destination account', async () => {
      for (const destinationAccountId of [accountA1Id, accountB1Id]) {
        await request(app.getHttpServer())
          .post('/payments')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            destinationAccountId,
            amount: '700',
            currency: 'BRL',
            method: 'pix',
            idempotencyKey: 'payment-1',
          })
          .expect(201);
      }

      expect(await prisma.payment.count()).toBe(2);
    });

    it('scopes reversal keys to the reversed transfer', async () => {
      const transfers = await Promise.all(
        ['reverse-source-1', 'reverse-source-2'].map(idempotencyKey =>
          transfer(adminToken, {
            sourceAccountId: accountA1Id,
            destinationAccountId: accountB1Id,
            amount: '1000',
            idempotencyKey,
          }).expect(201),
        ),
      );

      for (const created of transfers) {
        const reversed = await request(app.getHttpServer())
          .post(`/transfers/${created.body.id}/reverse`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ reason: 'Customer request', idempotencyKey: 'reversal-1' })
          .expect(200);
        expect(reversed.body.status).toBe('reversed');
      }
    });
  });

  describe('domain constraints', () => {
    const baseTransfer = () => ({
      id: randomUUID(),
      idempotencyKey: randomUUID(),
      sourceAccountId: accountA1Id,
      destinationAccountId: accountB1Id,
      amount: 100n,
      currency: 'BRL',
      status: 'posted',
    });

    it.each([
      ['a non-positive amount', { amount: 0n }],
      ['the same source and destination', { destinationAccountId: '' }],
      ['an unknown status', { status: 'settled' }],
      ['a lowercase currency', { currency: 'brl' }],
    ])('rejects transfers with %s', async (_label, override) => {
      const data = { ...baseTransfer(), ...override };
      if (data.destinationAccountId === '') {
        data.destinationAccountId = accountA1Id;
      }
      await expect(prisma.transfer.create({ data })).rejects.toThrow();
    });

    it('rejects unknown account, customer, and user values', async () => {
      await expect(
        prisma.account.update({ where: { id: accountA1Id }, data: { status: 'suspended' } }),
      ).rejects.toThrow();
      await expect(
        prisma.account.update({ where: { id: accountA1Id }, data: { type: 'credit' } }),
      ).rejects.toThrow();
      await expect(
        prisma.customer.update({ where: { id: customerAId }, data: { status: 'deleted' } }),
      ).rejects.toThrow();
      await expect(
        prisma.user.create({
          data: {
            id: randomUUID(),
            email: 'root@nyx.test',
            name: 'Root',
            passwordHash: 'x',
            role: 'root',
          },
        }),
      ).rejects.toThrow();
    });

    it('rejects invalid payments and deposits', async () => {
      await expect(
        prisma.payment.create({
          data: {
            id: randomUUID(),
            idempotencyKey: randomUUID(),
            destinationAccountId: accountA1Id,
            amount: 100n,
            currency: 'BRL',
            method: 'cash',
            status: 'completed',
          },
        }),
      ).rejects.toThrow();
      await expect(
        prisma.deposit.create({
          data: {
            id: randomUUID(),
            idempotencyKey: randomUUID(),
            requestHash: 'x',
            accountId: accountA1Id,
            amount: -5n,
            currency: 'BRL',
            responseBody: '{}',
          },
        }),
      ).rejects.toThrow();
    });

    it('rejects unknown outbox and webhook statuses', async () => {
      await expect(
        prisma.outboxEvent.create({
          data: {
            id: randomUUID(),
            eventType: 'test',
            aggregateType: 'test',
            aggregateId: randomUUID(),
            payload: '{}',
            status: 'done',
          },
        }),
      ).rejects.toThrow();
      await expect(
        prisma.webhookEndpoint.create({
          data: {
            id: randomUUID(),
            url: 'https://example.com/hook',
            secret: 'x',
            events: ['*'],
            status: 'paused',
          },
        }),
      ).rejects.toThrow();
    });
  });
});
