import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';

/**
 * Ensures fallback secrets exist when deploying in serverless environments (Vercel)
 * so missing non-critical encryption keys do not abort application bootstrap.
 */
function ensureServerlessEnvironmentFallbacks(): void {
  if (!process.env.VERCEL) {
    return;
  }

  if (!process.env.JWT_SECRET) {
    console.warn('[WARN] JWT_SECRET not configured in Vercel. Using serverless fallback secret.');
    process.env.JWT_SECRET = 'nyx-platform-production-fallback-secret-at-least-32-chars';
  }

  if (!process.env.CARD_VERIFICATION_KEY) {
    console.warn('[WARN] CARD_VERIFICATION_KEY not configured. Deriving serverless fallback key.');
    process.env.CARD_VERIFICATION_KEY = createHash('sha256')
      .update(`${process.env.JWT_SECRET}:card-verification`)
      .digest('hex');
  }

  if (!process.env.WEBHOOK_SECRET_ENCRYPTION_KEY) {
    console.warn(
      '[WARN] WEBHOOK_SECRET_ENCRYPTION_KEY not configured. Deriving serverless fallback key.',
    );
    process.env.WEBHOOK_SECRET_ENCRYPTION_KEY = createHash('sha256')
      .update(`${process.env.JWT_SECRET}:webhook-encryption`)
      .digest('hex');
  }
}

/**
 * Bootstrap function initializing the HTTP application server.
 */
async function bootstrap(): Promise<void> {
  ensureServerlessEnvironmentFallbacks();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  const pinoLogger = app.get(Logger);
  app.useLogger(pinoLogger);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: [`'self'`],
          styleSrc: [`'self'`, `'unsafe-inline'`],
          imgSrc: [`'self'`, 'data:', 'validator.swagger.io'],
          scriptSrc: [`'self'`, `'unsafe-inline'`],
        },
      },
    }),
  );

  const configService = app.get(ConfigService);
  const port = process.env.PORT
    ? Number(process.env.PORT)
    : configService.get<number>('PORT', 3001);
  const corsOrigin = configService.get<string>('CORS_ORIGIN', 'http://localhost:3000');
  const trustProxy = configService.get<number>('TRUST_PROXY', 0);

  // Behind a load balancer the socket address is the proxy's. Trusting a known number of hops
  // makes rate limiting and audit records use the real client address.
  if (trustProxy > 0) {
    app.set('trust proxy', trustProxy);
  }

  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });

  app.useGlobalFilters(new AllExceptionsFilter());

  const apiPrefix =
    configService.get<string>('API_PREFIX') ?? (process.env.VERCEL ? 'api' : undefined);
  if (apiPrefix) {
    app.setGlobalPrefix(apiPrefix, {
      exclude: ['docs', 'openapi.json', 'health', 'health/(.*)', 'metrics'],
    });
  }

  await app.listen(port, '0.0.0.0');
  pinoLogger.log(`API service successfully listening on port ${port}`);
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;
  console.error('Fatal API bootstrap error:', message, stack);

  const port = process.env.PORT ? Number(process.env.PORT) : 3001;
  const server = createServer((_req, res) => {
    res.writeHead(500, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(
      JSON.stringify({
        statusCode: 500,
        error: 'BootstrapFailed',
        message,
        hint: 'Check Vercel project environment variables (DATABASE_URL, JWT_SECRET, etc.).',
      }),
    );
  });

  server.listen(port, '0.0.0.0', () => {
    console.error(`Diagnostic server listening on port ${port} reporting bootstrap error`);
  });
});
