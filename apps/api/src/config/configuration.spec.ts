import { validateEnvironment } from './configuration';

describe('Environment configuration', () => {
  const databaseUrl = 'postgresql://nyx_user:nyx_password@localhost:5432/nyx_test';

  it('should require a strong JWT secret in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
      }),
    ).toThrow('JWT_SECRET');

    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
        JWT_SECRET: 'short',
      }),
    ).toThrow('JWT_SECRET');
  });

  it('should require a JWT secret in development', () => {
    expect(() => validateEnvironment({ DATABASE_URL: databaseUrl })).toThrow('JWT_SECRET');
  });

  it('should generate a random JWT secret per process in the test environment', () => {
    const first = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: databaseUrl });
    const second = validateEnvironment({ NODE_ENV: 'test', DATABASE_URL: databaseUrl });

    expect(first.JWT_SECRET).toMatch(/^[a-f0-9]{64}$/);
    expect(first.JWT_SECRET).not.toBe(second.JWT_SECRET);
  });

  it('should accept a strong JWT secret in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
        JWT_SECRET: 'a-production-secret-with-at-least-32-characters',
        WEBHOOK_SECRET_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('hex'),
        CARD_VERIFICATION_KEY: Buffer.alloc(32, 2).toString('hex'),
      }),
    ).not.toThrow();
  });

  it('should require a card verification key in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
        JWT_SECRET: 'a-production-secret-with-at-least-32-characters',
        WEBHOOK_SECRET_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('hex'),
      }),
    ).toThrow('CARD_VERIFICATION_KEY');
  });

  it('should require a valid webhook secret encryption key in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: databaseUrl,
        JWT_SECRET: 'a-production-secret-with-at-least-32-characters',
      }),
    ).toThrow('WEBHOOK_SECRET_ENCRYPTION_KEY');
  });

  describe('outbox worker settings', () => {
    const base = { NODE_ENV: 'test', DATABASE_URL: databaseUrl };

    it('should apply defaults when the outbox variables are not set', () => {
      const config = validateEnvironment(base);

      expect(config.OUTBOX_POLL_INTERVAL_MS).toBe(1000);
      expect(config.OUTBOX_BATCH_SIZE).toBe(50);
      expect(config.OUTBOX_LEASE_MS).toBe(120_000);
      expect(config.OUTBOX_MAX_ATTEMPTS).toBe(8);
      expect(config.OUTBOX_RETRY_MAX_DELAY_MS).toBe(300_000);
      expect(config.OUTBOX_SHUTDOWN_TIMEOUT_MS).toBe(25_000);
    });

    it('should coerce numeric strings from the environment', () => {
      const config = validateEnvironment({
        ...base,
        OUTBOX_POLL_INTERVAL_MS: '250',
        OUTBOX_BATCH_SIZE: '200',
        OUTBOX_LEASE_MS: '60000',
        OUTBOX_MAX_ATTEMPTS: '12',
        OUTBOX_RETRY_MAX_DELAY_MS: '600000',
        OUTBOX_SHUTDOWN_TIMEOUT_MS: '10000',
      });

      expect(config.OUTBOX_POLL_INTERVAL_MS).toBe(250);
      expect(config.OUTBOX_BATCH_SIZE).toBe(200);
      expect(config.OUTBOX_LEASE_MS).toBe(60_000);
      expect(config.OUTBOX_MAX_ATTEMPTS).toBe(12);
      expect(config.OUTBOX_RETRY_MAX_DELAY_MS).toBe(600_000);
      expect(config.OUTBOX_SHUTDOWN_TIMEOUT_MS).toBe(10_000);
    });

    it.each([
      ['OUTBOX_POLL_INTERVAL_MS', '0'],
      ['OUTBOX_POLL_INTERVAL_MS', '600001'],
      ['OUTBOX_BATCH_SIZE', '0'],
      ['OUTBOX_BATCH_SIZE', '501'],
      ['OUTBOX_BATCH_SIZE', '2.5'],
      ['OUTBOX_LEASE_MS', '999'],
      ['OUTBOX_MAX_ATTEMPTS', '0'],
      ['OUTBOX_MAX_ATTEMPTS', '101'],
      ['OUTBOX_RETRY_MAX_DELAY_MS', '999'],
      ['OUTBOX_RETRY_MAX_DELAY_MS', '86400001'],
      ['OUTBOX_SHUTDOWN_TIMEOUT_MS', '-1'],
      ['OUTBOX_BATCH_SIZE', 'many'],
    ])('should reject %s=%s', (name, value) => {
      expect(() => validateEnvironment({ ...base, [name]: value })).toThrow(name);
    });
  });
});
