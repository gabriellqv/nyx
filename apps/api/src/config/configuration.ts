import { randomBytes } from 'node:crypto';
import { z } from 'zod';

/**
 * Environment configuration schema.
 * Enforces fail-fast validation during application bootstrap to prevent
 * runtime failures caused by missing or misconfigured infrastructure settings.
 */
export const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(3001),
    DATABASE_URL: z.string().url(),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
    /** Number of reverse proxies in front of the API, used to resolve the client IP. */
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    JWT_SECRET: z.string().min(32).optional(),
    WEBHOOK_SECRET_ENCRYPTION_KEY: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .optional(),
    CARD_VERIFICATION_KEY: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .optional(),
  })
  .superRefine((config, context) => {
    if (config.NODE_ENV !== 'test' && !config.JWT_SECRET) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET is required outside the test environment',
      });
    }
    if (config.NODE_ENV === 'production' && !config.WEBHOOK_SECRET_ENCRYPTION_KEY) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['WEBHOOK_SECRET_ENCRYPTION_KEY'],
        message: 'WEBHOOK_SECRET_ENCRYPTION_KEY is required in production',
      });
    }
    if (config.NODE_ENV === 'production' && !config.CARD_VERIFICATION_KEY) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CARD_VERIFICATION_KEY'],
        message: 'CARD_VERIFICATION_KEY is required in production',
      });
    }
  });

export type EnvironmentConfig = z.infer<typeof environmentSchema>;

/**
 * Validates process.env variables against the environment schema.
 */
export function validateEnvironment(config: Record<string, unknown>): EnvironmentConfig {
  const result = environmentSchema.safeParse(config);

  if (!result.success) {
    const errorDetails = result.error.issues
      .map(err => `${err.path.join('.')}: ${err.message}`)
      .join('; ');
    throw new Error(`Environment validation failed: ${errorDetails}`);
  }

  // Tests sign their own tokens through the application, so a random per-process secret is
  // enough. There is never a fixed, publicly known signing key.
  if (result.data.NODE_ENV === 'test' && !result.data.JWT_SECRET) {
    return { ...result.data, JWT_SECRET: randomBytes(32).toString('hex') };
  }

  return result.data;
}
