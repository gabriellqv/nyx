import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createCardSchema,
  simulateCardPurchaseSchema,
  updateCardLimitSchema,
  updateCardStatusSchema,
  type CardCredentialsResponse,
  type CardResponse,
  type CardTransactionResponse,
  type IssuedCardResponse,
  type UserProfile,
} from '@nyx/contracts';
import { CardsService } from './cards.service';
import { CurrentUser, Roles } from '../auth/infrastructure/decorators/auth.decorators';
import { createAuditRequestContext } from '../audit/audit.service';
import { CORRELATION_ID_HEADER } from '../../common/middleware/correlation-id.middleware';

@Controller('cards')
@Roles('user', 'admin')
export class CardsController {
  constructor(private readonly cardsService: CardsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<IssuedCardResponse> {
    const parseResult = createCardSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.cardsService.createCard(
      parseResult.data,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  @Get()
  async list(
    @CurrentUser() user: UserProfile,
    @Query('accountId') accountId?: string,
  ): Promise<CardResponse[]> {
    return this.cardsService.listCards(user, accountId);
  }

  @Get(':id/credentials')
  async revealCredentials(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<CardCredentialsResponse> {
    return this.cardsService.revealCardCredentials(
      id,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  @Get(':id/transactions')
  async listTransactions(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile,
  ): Promise<CardTransactionResponse[]> {
    return this.cardsService.listCardTransactions(id, user);
  }

  @Patch(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<CardResponse> {
    const parseResult = updateCardStatusSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.cardsService.updateCardStatus(
      id,
      parseResult.data,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  @Patch(':id/limit')
  async updateLimit(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<CardResponse> {
    const parseResult = updateCardLimitSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.cardsService.updateCardLimit(
      id,
      parseResult.data,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  /**
   * Simulates a merchant authorization. Declines are returned with HTTP 200 and a
   * `declineReason`, the way card authorization responses report them.
   */
  @Post('simulate-purchase')
  @HttpCode(HttpStatus.OK)
  async simulatePurchase(
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<CardTransactionResponse> {
    const parseResult = simulateCardPurchaseSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.cardsService.simulatePurchase(
      parseResult.data,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }
}
