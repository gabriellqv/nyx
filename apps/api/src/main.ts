import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';

/**
 * Bootstrap function initializing the HTTP application server.
 */
async function bootstrap(): Promise<unknown> {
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
  const port = configService.get<number>('PORT', 3001);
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
      exclude: ['docs', 'openapi.json', 'health/(.*)', 'metrics'],
    });
  }

  if (process.env.VERCEL) {
    await app.init();
    return app.getHttpAdapter().getInstance();
  }

  await app.listen(port);
  pinoLogger.log(`API service successfully listening on port ${port}`);
  return app.getHttpAdapter().getInstance();
}

let cachedHandler: ((req: unknown, res: unknown) => Promise<void>) | null = null;

if (!process.env.VERCEL) {
  void bootstrap();
}

interface ServerlessResponse {
  status: (code: number) => { json: (body: unknown) => void };
}

export default async function handler(req: unknown, res: unknown): Promise<unknown> {
  try {
    if (!cachedHandler) {
      cachedHandler = (await bootstrap()) as (req: unknown, res: unknown) => Promise<void>;
    }
    return await cachedHandler(req, res);
  } catch (error) {
    if (
      res &&
      typeof res === 'object' &&
      'status' in res &&
      typeof (res as ServerlessResponse).status === 'function'
    ) {
      return (res as ServerlessResponse).status(500).json({
        statusCode: 500,
        error: 'BootstrapError',
        message: error instanceof Error ? error.message : String(error),
      });
    }
    throw error;
  }
}
