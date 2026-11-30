import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { validateEnvironment } from '../config/configuration';
import { PrismaModule } from '../infrastructure/database/prisma.module';
import { OutboxModule } from '../modules/outbox/outbox.module';
import { WebhookDeliveryModule } from '../modules/webhooks/webhook-delivery.module';
import { OutboxWorker } from './outbox-worker.service';

/**
 * Root module of the outbox worker process: configuration, database, outbox, and webhook
 * dispatch. No HTTP server, controllers, or guards.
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
      },
    }),
    PrismaModule,
    OutboxModule,
    WebhookDeliveryModule,
  ],
  providers: [OutboxWorker],
})
export class WorkerModule {}
