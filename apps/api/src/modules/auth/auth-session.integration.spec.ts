import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AllExceptionsFilter } from '../../common/filters/http-exception.filter';
import { resetFinancialData } from '../../testing/financial-fixtures';

const REFRESH_COOKIE = 'nyx_refresh_token';

function readRefreshCookie(response: request.Response): string | undefined {
  const header = response.headers['set-cookie'] as unknown;
  const cookies = Array.isArray(header) ? (header as string[]) : [];
  const cookie = cookies.find(value => value.startsWith(`${REFRESH_COOKIE}=`));
  return cookie;
}

function cookieValue(cookie: string | undefined): string {
  return cookie?.split(';')[0]?.slice(REFRESH_COOKIE.length + 1) ?? '';
}

describe('Auth sessions (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const credentials = { email: 'session.user@nyx.test', password: 'correct-horse-battery' };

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
    await prisma.user.deleteMany();
    await prisma.$disconnect();
    await app.close();
  });

  beforeEach(async () => {
    await resetFinancialData(prisma);
    await prisma.user.deleteMany();
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ name: 'Session User', ...credentials })
      .expect(201);
  });

  function login(body: Record<string, string> = credentials) {
    return request(app.getHttpServer()).post('/auth/login').send(body);
  }

  function refresh(cookie: string | undefined) {
    return request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', cookie ? [cookie.split(';')[0] as string] : []);
  }

  describe('tokens', () => {
    it('issues short-lived access tokens bound to issuer and audience', async () => {
      const response = await login().expect(200);
      const payload = app.get(JwtService).decode(response.body.accessToken) as {
        exp: number;
        iat: number;
        iss?: string;
        aud?: string;
      };

      expect(payload.exp - payload.iat).toBeLessThanOrEqual(15 * 60);
      expect(payload.iss).toBe('nyx-api');
      expect(payload.aud).toBe('nyx-console');
      expect(response.body.accessTokenExpiresIn).toBe(15 * 60);
    });

    it('rejects tokens that were not issued for this API', async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { email: credentials.email } });
      const foreignToken = app
        .get(JwtService)
        .sign(
          { sub: user.id, email: user.email, name: user.name, role: 'admin', customerId: null },
          { issuer: 'someone-else', audience: 'nyx-console' },
        );

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${foreignToken}`)
        .expect(401);
    });

    it('applies role changes to tokens that were already issued', async () => {
      await prisma.user.update({ where: { email: credentials.email }, data: { role: 'admin' } });
      const response = await login().expect(200);

      await prisma.user.update({ where: { email: credentials.email }, data: { role: 'user' } });

      await request(app.getHttpServer())
        .get('/customers')
        .set('Authorization', `Bearer ${response.body.accessToken}`)
        .expect(403);
    });

    it('rejects tokens of deleted users', async () => {
      const response = await login().expect(200);
      await prisma.user.deleteMany();

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${response.body.accessToken}`)
        .expect(401);
    });
  });

  describe('refresh tokens', () => {
    it('sets the refresh token in an httpOnly cookie and never in the body', async () => {
      const response = await login().expect(200);
      const cookie = readRefreshCookie(response);

      expect(cookie).toBeDefined();
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).toMatch(/Path=\/auth/i);
      expect(JSON.stringify(response.body)).not.toContain(cookieValue(cookie));
    });

    it('rotates the refresh token and returns a new access token', async () => {
      const first = readRefreshCookie(await login().expect(200));

      const refreshed = await refresh(first).expect(200);
      const second = readRefreshCookie(refreshed);

      expect(refreshed.body.accessToken).toBeDefined();
      expect(refreshed.body.user.email).toBe(credentials.email);
      expect(cookieValue(second)).not.toBe(cookieValue(first));
    });

    it('revokes the whole session when a rotated refresh token is reused', async () => {
      const first = readRefreshCookie(await login().expect(200));
      const second = readRefreshCookie(await refresh(first).expect(200));

      await refresh(first).expect(401);
      await refresh(second).expect(401);

      const audit = await prisma.auditLog.findFirst({
        where: { action: 'SESSION_REFRESH_REUSE_DETECTED' },
      });
      expect(audit).not.toBeNull();
    });

    it('revokes the session on logout', async () => {
      const cookie = readRefreshCookie(await login().expect(200));

      await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Cookie', [cookie?.split(';')[0] as string])
        .expect(204);

      await refresh(cookie).expect(401);
    });

    it('invalidates every session and access token on logout from all devices', async () => {
      const response = await login().expect(200);
      const cookie = readRefreshCookie(response);

      await request(app.getHttpServer())
        .post('/auth/logout-all')
        .set('Authorization', `Bearer ${response.body.accessToken}`)
        .expect(204);

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${response.body.accessToken}`)
        .expect(401);
      await refresh(cookie).expect(401);
    });
  });

  describe('login protection', () => {
    it('locks the account for a while after five failed attempts', async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await login({ ...credentials, password: 'wrong-password' }).expect(401);
      }

      const blocked = await login().expect(401);
      expect(blocked.body.message).toBe('Invalid email or password');

      const [user] = await prisma.$queryRaw<Array<{ locked_until: Date | null }>>`
        SELECT locked_until FROM users WHERE email = ${credentials.email}
      `;
      expect(user?.locked_until?.getTime()).toBeGreaterThan(Date.now());
    });

    it('accepts emails regardless of letter case', async () => {
      await login({ ...credentials, email: 'Session.User@NYX.test' }).expect(200);
    });

    it('stores passwords with a bcrypt cost of at least 12', async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { email: credentials.email } });
      expect(Number(user.passwordHash.split('$')[2])).toBeGreaterThanOrEqual(12);
    });
  });
});
