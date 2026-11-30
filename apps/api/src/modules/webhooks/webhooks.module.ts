import { Module } from '@nestjs/common';
import { WebhookService } from './webhook.service';
import { WebhookDeliveryModule } from './webhook-delivery.module';
import { OutboxEventsService } from './outbox-events.service';
import { WebhooksController } from './presentation/webhooks.controller';

@Module({
  imports: [WebhookDeliveryModule],
  controllers: [WebhooksController],
  providers: [WebhookService, OutboxEventsService],
  exports: [WebhookService, WebhookDeliveryModule],
})
export class WebhooksModule {}
