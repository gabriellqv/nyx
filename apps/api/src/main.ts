import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';

/**
 * Bootstrap function initializing the HTTP application server.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.use(helmet());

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

  await app.listen(port);
  logger.log(`API service successfully listening on port ${port}`);
}

void bootstrap();
