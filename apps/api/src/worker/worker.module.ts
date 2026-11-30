import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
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
    PrismaModule,
    OutboxModule,
    WebhookDeliveryModule,
  ],
  providers: [OutboxWorker],
})
export class WorkerModule {}
