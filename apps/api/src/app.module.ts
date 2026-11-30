import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { validateEnvironment } from './config/configuration';
import { PrismaModule } from './infrastructure/database/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { CustomersModule } from './modules/customers/customers.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { TransfersModule } from './modules/transfers/transfers.module';
import { AuthModule } from './modules/auth/auth.module';
import { AuditModule } from './modules/audit/audit.module';
import { OutboxModule } from './modules/outbox/outbox.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { ReconciliationModule } from './modules/reconciliation/reconciliation.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { CardsModule } from './modules/cards/cards.module';
import { PixModule } from './modules/pix/pix.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { ObservabilityModule } from './modules/observability/observability.module';
import { DocsModule } from './modules/docs/docs.module';
import {
  CorrelationIdMiddleware,
  CORRELATION_ID_HEADER,
} from './common/middleware/correlation-id.middleware';
import { ObservabilityMiddleware } from './modules/observability/observability.middleware';
import { RequestContext } from './common/context/request-context';
import { JwtAuthGuard } from './modules/auth/infrastructure/guards/jwt-auth.guard';
import { RolesGuard } from './modules/auth/infrastructure/guards/roles.guard';

/**
 * Root application module orchestrating domain modules and core infrastructure.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env', '../.env'],
      validate: validateEnvironment,
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
        ...(process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test'
          ? {
              transport: {
                target: 'pino-pretty',
                options: {
                  colorize: true,
                  singleLine: true,
                },
              },
            }
          : {}),
        genReqId: req =>
          (req.headers[CORRELATION_ID_HEADER] as string) ||
          (req.headers['x-request-id'] as string) ||
          randomUUID(),
        customProps: req => ({
          correlationId:
            (req.headers[CORRELATION_ID_HEADER] as string) || RequestContext.getCorrelationId(),
        }),
        customLogLevel: (_req, res, err) => {
          if (res.statusCode >= 500 || err) return 'error';
          if (res.statusCode >= 400) return 'warn';
          return 'info';
        },
        redact: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.body.password',
          'req.body.token',
          'req.body.refreshToken',
          'req.body.secret',
          'req.body.cvv',
          'req.body.cardNumber',
        ],
        mixin: () => {
          const correlationId = RequestContext.getCorrelationId();
          return correlationId ? { correlationId } : {};
        },
      },
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),
    PrismaModule,
    AuditModule,
    OutboxModule,
    ObservabilityModule,
    DocsModule,
    HealthModule,
    AuthModule,
    CustomersModule,
    LedgerModule,
    AccountsModule,
    TransfersModule,
    PaymentsModule,
    CardsModule,
    PixModule,
    OnboardingModule,
    WebhooksModule,
    ReconciliationModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware, ObservabilityMiddleware).forRoutes('*');
  }
}
