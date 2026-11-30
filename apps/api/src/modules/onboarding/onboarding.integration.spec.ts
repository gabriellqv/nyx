import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AllExceptionsFilter } from '../../common/filters/http-exception.filter';
import { createTestAccessToken } from '../../testing/auth-test-helper';
import { createTestCustomer, resetFinancialData } from '../../testing/financial-fixtures';

const VALID_CPF = '529.982.247-25';
const OTHER_VALID_CPF = '111.444.777-35';

function yearsAgo(years: number): string {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() - years);
  return date.toISOString().slice(0, 10);
}

function accountNumberCheckDigitIsValid(accountNumber: string): boolean {
  const match = /^0001-(\d{6})-(\d)$/.exec(accountNumber);
  if (!match) return false;
  const digits = `0001${match[1]}`;
  const sum = [...digits].reduce(
    (total, digit, index) => total + Number(digit) * (digits.length + 1 - index),
    0,
  );
  const remainder = (sum * 10) % 11;
  return String(remainder === 10 ? 0 : remainder) === match[2];
}

describe('Customer onboarding (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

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
  });

  async function registerUser(email = 'nova.cliente@nyx.test'): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Nova Cliente', email, password: 'senha-segura-123' })
      .expect(201);
    return response.body.accessToken as string;
  }

  function onboard(token: string, body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post('/onboarding')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  const validBody = {
    fullName: 'Nova Cliente da Silva',
    documentNumber: VALID_CPF,
    birthDate: yearsAgo(30),
  };

  it('turns a registered user into a customer with a BRL checking account', async () => {
    const token = await registerUser();

    const response = await onboard(token, validBody).expect(201);

    expect(response.body.customer).toMatchObject({
      name: 'Nova Cliente da Silva',
      email: 'nova.cliente@nyx.test',
      documentNumber: '52998224725',
      status: 'active',
    });
    expect(response.body.account).toMatchObject({
      currency: 'BRL',
      type: 'checking',
      status: 'active',
      balance: '0',
    });
    expect(accountNumberCheckDigitIsValid(response.body.account.accountNumber)).toBe(true);

    // The same access token reflects the new customer link immediately.
    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body.customerId).toBe(response.body.customer.id);

    const accounts = await request(app.getHttpServer())
      .get('/accounts')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(accounts.body.items.map((account: { id: string }) => account.id)).toEqual([
      response.body.account.id,
    ]);

    // The holder can register their own CPF as a Pix key right away.
    await request(app.getHttpServer())
      .post('/pix/keys')
      .set('Authorization', `Bearer ${token}`)
      .send({ accountId: response.body.account.id, keyType: 'cpf', keyValue: VALID_CPF })
      .expect(201);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'CUSTOMER_ONBOARDED' } });
    expect(audit?.resourceId).toBe(response.body.customer.id);
  });

  it('rejects an invalid CPF', async () => {
    const token = await registerUser();
    await onboard(token, { ...validBody, documentNumber: '123.456.789-00' }).expect(400);
  });

  it('rejects applicants under 18', async () => {
    const token = await registerUser();
    await onboard(token, { ...validBody, birthDate: yearsAgo(17) }).expect(422);
  });

  it('rejects a CPF that already belongs to a customer', async () => {
    await createTestCustomer(prisma, {
      name: 'Existing Customer',
      email: 'existing@nyx.test',
      documentNumber: '52998224725',
    });
    const token = await registerUser();

    await onboard(token, validBody).expect(409);
  });

  it('does not attach an existing customer record that shares the email', async () => {
    const existingId = await createTestCustomer(prisma, {
      name: 'Existing Customer',
      email: 'nova.cliente@nyx.test',
      documentNumber: '11144477735',
    });
    const token = await registerUser();

    await onboard(token, validBody).expect(409);

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: 'nova.cliente@nyx.test' },
    });
    expect(user.customerId).toBeNull();
    expect(await prisma.account.count({ where: { customerId: existingId } })).toBe(0);
  });

  it('onboards each user only once, including concurrent attempts', async () => {
    const token = await registerUser();

    const responses = await Promise.all([
      onboard(token, validBody),
      onboard(token, { ...validBody, documentNumber: OTHER_VALID_CPF }),
    ]);
    expect(responses.map(response => response.status).sort()).toEqual([201, 409]);

    await onboard(token, validBody).expect(409);
    expect(await prisma.customer.count()).toBe(1);
    expect(await prisma.account.count()).toBe(1);
  });

  it('is only available to users without a customer', async () => {
    const adminToken = await createTestAccessToken(app, { role: 'admin' });
    await onboard(adminToken, validBody).expect(403);

    await request(app.getHttpServer()).post('/onboarding').send(validBody).expect(401);
  });
});
