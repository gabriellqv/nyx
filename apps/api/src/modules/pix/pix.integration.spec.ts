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

describe('Pix (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let customerAId: string;
  let customerBId: string;
  let accountAId: string;
  let accountBId: string;
  let accountAUsdId: string;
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
      documentNumber: '529.982.247-25',
    });
    customerBId = await createTestCustomer(prisma, {
      name: 'Bruno Lima',
      email: 'bruno@nyx.test',
      documentNumber: '111.444.777-35',
    });
    accountAId = await createFundedAccount(prisma, {
      customerId: customerAId,
      currency: 'BRL',
      balance: 50_000n,
    });
    accountAUsdId = await createFundedAccount(prisma, {
      customerId: customerAId,
      currency: 'USD',
      balance: 50_000n,
    });
    accountBId = await createFundedAccount(prisma, {
      customerId: customerBId,
      currency: 'BRL',
      balance: 0n,
    });

    userAToken = await createTestAccessToken(app, { role: 'user', customerId: customerAId });
    userBToken = await createTestAccessToken(app, { role: 'user', customerId: customerBId });
    unlinkedUserToken = await createTestAccessToken(app, { role: 'user', customerId: null });
  });

  function registerKey(token: string, body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post('/pix/keys')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  function resolveKey(token: string, key: string) {
    return request(app.getHttpServer())
      .get('/pix/resolve')
      .query({ key })
      .set('Authorization', `Bearer ${token}`);
  }

  describe('key ownership', () => {
    it('rejects a CPF key that does not belong to the account holder', async () => {
      await registerKey(userBToken, {
        accountId: accountBId,
        keyType: 'cpf',
        keyValue: '529.982.247-25',
      }).expect(422);
    });

    it('registers the account holder CPF as an active key', async () => {
      const response = await registerKey(userAToken, {
        accountId: accountAId,
        keyType: 'cpf',
        keyValue: '529.982.247-25',
      }).expect(201);

      expect(response.body.keyValue).toBe('52998224725');
      expect(response.body.status).toBe('active');
    });

    it('rejects an email key that differs from the registered email', async () => {
      await registerKey(userBToken, {
        accountId: accountBId,
        keyType: 'email',
        keyValue: 'ana@nyx.test',
      }).expect(422);
    });

    it('keeps phone keys pending until the verification code is confirmed', async () => {
      const created = await registerKey(userAToken, {
        accountId: accountAId,
        keyType: 'phone',
        keyValue: '+55 11 98888-7777',
      }).expect(201);

      expect(created.body.status).toBe('pending_verification');
      expect(created.body.verificationCode).toMatch(/^\d{6}$/);
      await resolveKey(userBToken, '+5511988887777').expect(404);

      const wrongCode = created.body.verificationCode === '000000' ? '000001' : '000000';
      await request(app.getHttpServer())
        .post(`/pix/keys/${created.body.id}/verify`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ code: wrongCode })
        .expect(400);

      const verified = await request(app.getHttpServer())
        .post(`/pix/keys/${created.body.id}/verify`)
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ code: created.body.verificationCode })
        .expect(200);
      expect(verified.body.status).toBe('active');

      await resolveKey(userBToken, '+5511988887777').expect(200);
    });

    it('generates random keys on the server', async () => {
      await registerKey(userAToken, {
        accountId: accountAId,
        keyType: 'random',
        keyValue: 'chosen-by-client',
      }).expect(400);

      const response = await registerKey(userAToken, {
        accountId: accountAId,
        keyType: 'random',
      }).expect(201);
      expect(response.body.keyValue).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    });

    it('limits each account to five keys', async () => {
      for (let index = 0; index < 5; index += 1) {
        await registerKey(userAToken, { accountId: accountAId, keyType: 'random' }).expect(201);
      }

      await registerKey(userAToken, { accountId: accountAId, keyType: 'random' }).expect(409);
    });

    it('returns a conflict instead of a server error for concurrent duplicate keys', async () => {
      const responses = await Promise.all([
        registerKey(userAToken, {
          accountId: accountAId,
          keyType: 'phone',
          keyValue: '+5511977776666',
        }),
        registerKey(userBToken, {
          accountId: accountBId,
          keyType: 'phone',
          keyValue: '+5511977776666',
        }),
      ]);

      expect(responses.map(response => response.status).sort()).toEqual([201, 409]);
    });

    it('forbids registering keys on accounts owned by another customer', async () => {
      await registerKey(userBToken, { accountId: accountAId, keyType: 'random' }).expect(403);
    });
  });

  describe('directory lookup', () => {
    it('does not expose internal account identifiers', async () => {
      await registerKey(userAToken, {
        accountId: accountAId,
        keyType: 'email',
        keyValue: 'ANA@nyx.test',
      }).expect(201);

      const response = await resolveKey(userBToken, 'ana@nyx.test').expect(200);

      expect(response.body.destinationAccountId).toBeUndefined();
      expect(JSON.stringify(response.body)).not.toContain(accountAId);
      expect(response.body.recipientName).toBe('Ana Souza');
    });

    it('forbids lookups by users that are not linked to a customer', async () => {
      await resolveKey(unlinkedUserToken, 'ana@nyx.test').expect(403);
    });
  });

  describe('transfers', () => {
    it('moves BRL to the account that owns the key', async () => {
      await registerKey(userBToken, {
        accountId: accountBId,
        keyType: 'cpf',
        keyValue: '11144477735',
      }).expect(201);

      const response = await request(app.getHttpServer())
        .post('/pix/transfers')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          sourceAccountId: accountAId,
          pixKey: '111.444.777-35',
          amount: '1999',
          idempotencyKey: randomUUID(),
        })
        .expect(201);

      expect(response.body.currency).toBe('BRL');
      const destination = await prisma.account.findUniqueOrThrow({ where: { id: accountBId } });
      expect(destination.balance).toBe(1_999n);
    });

    it('rejects Pix transfers from non-BRL accounts', async () => {
      await registerKey(userBToken, {
        accountId: accountBId,
        keyType: 'cpf',
        keyValue: '11144477735',
      }).expect(201);

      await request(app.getHttpServer())
        .post('/pix/transfers')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({
          sourceAccountId: accountAUsdId,
          pixKey: '11144477735',
          amount: '1000',
          idempotencyKey: randomUUID(),
        })
        .expect(400);
    });
  });
});
