import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  HttpStatus,
  HttpCode,
  BadRequestException,
  Headers,
  Ip,
} from '@nestjs/common';
import {
  outboxEventListQuerySchema,
  registerWebhookEndpointSchema,
  type OutboxEventPageResponse,
  type OutboxEventResponse,
  type RegisterWebhookEndpointRequest,
  type UserProfile,
  type WebhookEndpointResponse,
  type WebhookDeliveryResponse,
} from '@nyx/contracts';
import { WebhookService } from '../webhook.service';
import { WebhookDispatcher, DispatchBatchResult } from '../webhook-dispatcher.service';
import { OutboxEventsService } from '../outbox-events.service';
import { CurrentUser, Roles } from '../../auth/infrastructure/decorators/auth.decorators';
import { createAuditRequestContext } from '../../audit/audit.service';
import { CORRELATION_ID_HEADER } from '../../../common/middleware/correlation-id.middleware';

@Controller('webhooks')
@Roles('admin')
export class WebhooksController {
  constructor(
    private readonly webhookService: WebhookService,
    private readonly webhookDispatcher: WebhookDispatcher,
    private readonly outboxEventsService: OutboxEventsService,
  ) {}

  @Post('endpoints')
  @HttpCode(HttpStatus.CREATED)
  async registerEndpoint(
    @Body() body: unknown,
  ): Promise<WebhookEndpointResponse & { secret: string }> {
    const parseResult = registerWebhookEndpointSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.webhookService.registerEndpoint(parseResult.data as RegisterWebhookEndpointRequest);
  }

  @Get('endpoints')
  async listEndpoints(): Promise<WebhookEndpointResponse[]> {
    return this.webhookService.listEndpoints();
  }

  @Get('endpoints/:id')
  async getEndpoint(@Param('id') id: string): Promise<WebhookEndpointResponse> {
    return this.webhookService.getEndpoint(id);
  }

  @Delete('endpoints/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteEndpoint(@Param('id') id: string): Promise<void> {
    return this.webhookService.deleteEndpoint(id);
  }

  @Get('deliveries')
  async listDeliveries(
    @Query('endpointId') endpointId?: string,
  ): Promise<WebhookDeliveryResponse[]> {
    return this.webhookService.listDeliveries(endpointId);
  }

  /**
   * Dispatches one batch on demand. The outbox worker does this continuously; this route is for
   * manual runs and tests.
   */
  @Post('dispatch')
  @HttpCode(HttpStatus.OK)
  async dispatch(): Promise<DispatchBatchResult> {
    return this.webhookDispatcher.dispatchPending();
  }

  @Get('events')
  async listEvents(
    @Query('status') status?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<OutboxEventPageResponse> {
    const query = outboxEventListQuerySchema.safeParse({ status, limit, cursor });
    if (!query.success) {
      throw new BadRequestException(query.error.format());
    }
    return this.outboxEventsService.list(query.data);
  }

  @Post('events/:id/retry')
  @HttpCode(HttpStatus.OK)
  async retryEvent(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<OutboxEventResponse> {
    return this.outboxEventsService.requeue(
      id,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }
}
