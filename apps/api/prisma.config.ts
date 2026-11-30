import process from 'node:process';

try {
  process.loadEnvFile?.('.env');
} catch {
  try {
    process.loadEnvFile?.('../../.env');
  } catch {
    // Handled by runtime environment variables in CI/production
  }
}

export default {
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
};
