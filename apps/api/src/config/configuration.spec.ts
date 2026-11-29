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
});
