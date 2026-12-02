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
  ledgerBalance,
  resetFinancialData,
} from '../../testing/financial-fixtures';

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

describe('Cards (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let customerAId: string;
  let customerBId: string;
  let accountAId: string;
  let adminToken: string;
  let userAToken: string;
  let userBToken: string;
  let unlinkedUserToken: string;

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
      balance: 100_000n,
    });
    await createFundedAccount(prisma, {
      customerId: customerBId,
      currency: 'BRL',
      balance: 100_000n,
    });

    adminToken = await createTestAccessToken(app, { role: 'admin' });
    userAToken = await createTestAccessToken(app, { role: 'user', customerId: customerAId });
    userBToken = await createTestAccessToken(app, { role: 'user', customerId: customerBId });
    unlinkedUserToken = await createTestAccessToken(app, { role: 'user', customerId: null });
  });

  async function issueCard(
    token: string,
    overrides: Record<string, unknown> = {},
  ): Promise<{ id: string; cvv: string; cardNumber: string }> {
    const response = await request(app.getHttpServer())
      .post('/cards')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountId: accountAId, holderName: 'ANA SOUZA', dailyLimit: '1000000', ...overrides })
      .expect(201);
    return response.body;
  }

  function purchase(
    token: string,
    body: { cardId: string; cvv: string; amount: string; idempotencyKey?: string },
  ) {
    return request(app.getHttpServer())
      .post('/cards/simulate-purchase')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currency: 'BRL',
        merchantName: 'Padaria Central',
        merchantCategory: 'dining',
        idempotencyKey: body.idempotencyKey ?? randomUUID(),
        ...body,
      });
  }

  describe('issuance', () => {
    it('issues Luhn-valid card numbers and never persists the security code', async () => {
      const card = await issueCard(userAToken);

      expect(card.cardNumber).toMatch(/^\d{16}$/);
      expect(passesLuhn(card.cardNumber)).toBe(true);
      expect(card.cvv).toMatch(/^\d{3}$/);

      const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
        SELECT column_name FROM information_schema.columns WHERE table_name = 'cards'
      `;
      expect(
        columns.map(column => column.column_name).some(name => name.includes('cvv_hash')),
      ).toBe(false);
      const listed = await request(app.getHttpServer())
        .get('/cards')
        .set('Authorization', `Bearer ${userAToken}`)
        .expect(200);
      expect(listed.body[0].cvv).toBeUndefined();
      expect(listed.body[0].cardNumber).toBeUndefined();
    });

    it('rejects daily limits above the policy maximum', async () => {
      await request(app.getHttpServer())
        .post('/cards')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ accountId: accountAId, holderName: 'ANA SOUZA', dailyLimit: '900000000' })
        .expect(400);
    });

    it('forbids issuing cards for accounts owned by another customer', async () => {
      await request(app.getHttpServer())
        .post('/cards')
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ accountId: accountAId, holderName: 'BRUNO LIMA' })
        .expect(403);
    });
  });

  describe('access control', () => {
    it('returns no cards to users that are not linked to a customer', async () => {
      await issueCard(userAToken);

      const response = await request(app.getHttpServer())
        .get('/cards')
        .set('Authorization', `Bearer ${unlinkedUserToken}`)
        .expect(200);

      expect(response.body).toEqual([]);
    });

    it('lists only the cards that belong to the caller', async () => {
      await issueCard(userAToken);

      const response = await request(app.getHttpServer())
        .get('/cards')
        .set('Authorization', `Bearer ${userBToken}`)
        .expect(200);

      expect(response.body).toEqual([]);
    });

    it('forbids purchases with a card owned by another customer', async () => {
      const card = await issueCard(userAToken);

      await purchase(userBToken, { cardId: card.id, cvv: card.cvv, amount: '1000' }).expect(403);
    });

    it('reveals matching credentials only to the card owner and blocks cancelled cards', async () => {
      const card = await issueCard(userAToken);

      const revealed = await request(app.getHttpServer())
        .get(`/cards/${card.id}/credentials`)
        .set('Authorization', `Bearer ${userAToken}`)
        .expect(200);
      expect(revealed.body).toEqual({ cardNumber: card.cardNumber, cvv: card.cvv });

      await request(app.getHttpServer())
        .get(`/cards/${card.id}/credentials`)
        .set('Authorization', `Bearer ${userBToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .patch(`/cards/${card.id}/status`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ status: 'cancelled' })
        .expect(200);

      await request(app.getHttpServer())
        .get(`/cards/${card.id}/credentials`)
        .set('Authorization', `Bearer ${userAToken}`)
        .expect(409);
    });
  });

  describe('purchases', () => {
    it('never overdraws the account under concurrent purchases', async () => {
      const card = await issueCard(userAToken);

      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          purchase(userAToken, { cardId: card.id, cvv: card.cvv, amount: '30000' }),
        ),
      );

      const approved = responses.filter(response => response.body.status === 'approved');
      expect(approved).toHaveLength(3);
      expect(responses.every(response => response.status === 200)).toBe(true);

      const account = await prisma.account.findUniqueOrThrow({ where: { id: accountAId } });
      expect(account.balance).toBe(10_000n);
      expect(await ledgerBalance(prisma, accountAId)).toBe(10_000n);
    });

    it('enforces the daily limit under concurrent purchases', async () => {
      const card = await issueCard(userAToken, { dailyLimit: '50000' });

      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          purchase(userAToken, { cardId: card.id, cvv: card.cvv, amount: '20000' }),
        ),
      );

      const approved = responses.filter(response => response.body.status === 'approved');
      expect(approved).toHaveLength(2);
      const declined = responses.filter(response => response.body.status === 'declined');
      expect(
        declined.every(response => response.body.declineReason === 'DAILY_LIMIT_EXCEEDED'),
      ).toBe(true);
    });

    it('replays a purchase with the same idempotency key without charging twice', async () => {
      const card = await issueCard(userAToken);
      const idempotencyKey = randomUUID();

      const first = await purchase(userAToken, {
        cardId: card.id,
        cvv: card.cvv,
        amount: '2500',
        idempotencyKey,
      }).expect(200);
      const second = await purchase(userAToken, {
        cardId: card.id,
        cvv: card.cvv,
        amount: '2500',
        idempotencyKey,
      }).expect(200);

      expect(second.body.id).toBe(first.body.id);
      const account = await prisma.account.findUniqueOrThrow({ where: { id: accountAId } });
      expect(account.balance).toBe(97_500n);
      expect(await prisma.cardTransaction.count()).toBe(1);
    });

    it('returns the original purchase for concurrent retries with the same key', async () => {
      const card = await issueCard(userAToken);
      const idempotencyKey = randomUUID();

      const responses = await Promise.all(
        Array.from({ length: 3 }, () =>
          purchase(userAToken, { cardId: card.id, cvv: card.cvv, amount: '4000', idempotencyKey }),
        ),
      );

      expect(new Set(responses.map(response => response.body.id)).size).toBe(1);
      const account = await prisma.account.findUniqueOrThrow({ where: { id: accountAId } });
      expect(account.balance).toBe(96_000n);
    });

    it('rejects idempotency key reuse with different purchase parameters', async () => {
      const card = await issueCard(userAToken);
      const idempotencyKey = randomUUID();

      await purchase(userAToken, {
        cardId: card.id,
        cvv: card.cvv,
        amount: '2500',
        idempotencyKey,
      }).expect(200);
      await purchase(userAToken, {
        cardId: card.id,
        cvv: card.cvv,
        amount: '9999',
        idempotencyKey,
      }).expect(409);
    });

    it('declines purchases when the account is not active', async () => {
      const card = await issueCard(userAToken);
      await prisma.account.update({ where: { id: accountAId }, data: { status: 'frozen' } });

      const response = await purchase(userAToken, {
        cardId: card.id,
        cvv: card.cvv,
        amount: '1000',
      }).expect(200);

      expect(response.body.status).toBe('declined');
      expect(response.body.declineReason).toBe('ACCOUNT_INACTIVE');
      const account = await prisma.account.findUniqueOrThrow({ where: { id: accountAId } });
      expect(account.balance).toBe(100_000n);
    });

    it('blocks the card after three invalid security codes', async () => {
      const card = await issueCard(userAToken);
      const wrongCvv = card.cvv === '000' ? '001' : '000';

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const response = await purchase(userAToken, {
          cardId: card.id,
          cvv: wrongCvv,
          amount: '1000',
        }).expect(200);
        expect(response.body.declineReason).toBe('INVALID_CVV');
      }

      const blocked = await purchase(userAToken, {
        cardId: card.id,
        cvv: card.cvv,
        amount: '1000',
      }).expect(200);
      expect(blocked.body.declineReason).toBe('CARD_BLOCKED');

      const [stored] = await prisma.$queryRaw<Array<{ status: string; blocked_by: string }>>`
        SELECT status, blocked_by FROM cards WHERE id = ${card.id}
      `;
      expect(stored?.status).toBe('blocked');
      expect(stored?.blocked_by).toBe('security');
    });

    it('posts approved purchases to the ledger and keeps the account reconciled', async () => {
      const card = await issueCard(userAToken);

      const response = await purchase(userAToken, {
        cardId: card.id,
        cvv: card.cvv,
        amount: '12345',
      }).expect(200);

      const ledgerTransaction = await prisma.ledgerTransaction.findFirstOrThrow({
        where: { referenceType: 'card_purchase', referenceId: response.body.id },
        include: { entries: true },
      });
      expect(ledgerTransaction.entries).toHaveLength(2);

      const audit = await prisma.auditLog.findFirst({
        where: { resourceType: 'card_transaction', resourceId: response.body.id },
      });
      expect(audit).not.toBeNull();

      const reconciliation = await request(app.getHttpServer())
        .get(`/accounts/${accountAId}/reconcile`)
        .set('Authorization', `Bearer ${userAToken}`)
        .expect(200);
      expect(reconciliation.body.isReconciled).toBe(true);
      expect(reconciliation.body.accountBalance).toBe('87655');
    });

    it('lists card transactions only to the card owner', async () => {
      const card = await issueCard(userAToken);
      await purchase(userAToken, { cardId: card.id, cvv: card.cvv, amount: '1500' }).expect(200);

      const own = await request(app.getHttpServer())
        .get(`/cards/${card.id}/transactions`)
        .set('Authorization', `Bearer ${userAToken}`)
        .expect(200);
      expect(own.body).toHaveLength(1);
      expect(own.body[0].amount).toBe('1500');

      await request(app.getHttpServer())
        .get(`/cards/${card.id}/transactions`)
        .set('Authorization', `Bearer ${userBToken}`)
        .expect(403);
    });
  });

  describe('status and limits', () => {
    it('does not let customers unblock a card blocked by an operator', async () => {
      const card = await issueCard(userAToken);

      await request(app.getHttpServer())
        .patch(`/cards/${card.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'blocked' })
        .expect(200);

      await request(app.getHttpServer())
        .patch(`/cards/${card.id}/status`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ status: 'active' })
        .expect(403);
    });

    it('lets customers unblock cards they blocked themselves', async () => {
      const card = await issueCard(userAToken);

      await request(app.getHttpServer())
        .patch(`/cards/${card.id}/status`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ status: 'blocked' })
        .expect(200);

      const response = await request(app.getHttpServer())
        .patch(`/cards/${card.id}/status`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ status: 'active' })
        .expect(200);
      expect(response.body.status).toBe('active');
    });

    it('never reactivates a cancelled card', async () => {
      const card = await issueCard(userAToken);

      await request(app.getHttpServer())
        .patch(`/cards/${card.id}/status`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ status: 'cancelled' })
        .expect(200);

      await request(app.getHttpServer())
        .patch(`/cards/${card.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'active' })
        .expect(409);
    });

    it('updates the daily limit within the policy maximum', async () => {
      const card = await issueCard(userAToken);

      const response = await request(app.getHttpServer())
        .patch(`/cards/${card.id}/limit`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ dailyLimit: '250000' })
        .expect(200);
      expect(response.body.dailyLimit).toBe('250000');

      await request(app.getHttpServer())
        .patch(`/cards/${card.id}/limit`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ dailyLimit: '900000000' })
        .expect(400);
    });
  });

  describe('database invariants', () => {
    it('rejects negative account balances', async () => {
      await expect(
        prisma.account.update({ where: { id: accountAId }, data: { balance: -1n } }),
      ).rejects.toThrow();
    });
  });
});
