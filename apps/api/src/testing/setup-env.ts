/**
 * Test environment initialization file.
 * Redirects database traffic to nyx_test to prevent test suites
 * from truncating local development database tables and accounts.
 */

if (!process.env.TEST_DATABASE_URL && process.env.DATABASE_URL?.includes('/nyx_dev')) {
  process.env.DATABASE_URL = process.env.DATABASE_URL.replace('/nyx_dev', '/nyx_test');
} else if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL =
    'postgresql://nyx_user:nyx_password@localhost:5432/nyx_test?schema=public';
}

process.env.NODE_ENV = 'test';
