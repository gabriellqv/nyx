import { Module } from '@nestjs/common';
import { WebhookDispatcher } from './webhook-dispatcher.service';

/**
 * Webhook dispatch without HTTP routes, shared by the API and the outbox worker process.
 * Relies on the global Prisma and outbox modules.
 */
@Module({
  providers: [WebhookDispatcher],
  exports: [WebhookDispatcher],
})
export class WebhookDeliveryModule {}
