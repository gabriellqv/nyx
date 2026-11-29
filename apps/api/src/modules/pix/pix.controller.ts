import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  createPixKeySchema,
  transferPixSchema,
  verifyPixKeySchema,
  type CreatedPixKeyResponse,
  type PixKeyResponse,
  type ResolvePixKeyResponse,
  type TransferResponse,
  type UserProfile,
} from '@nyx/contracts';
import { PixService } from './pix.service';
import { CurrentUser, Roles } from '../auth/infrastructure/decorators/auth.decorators';
import { createAuditRequestContext } from '../audit/audit.service';
import { CORRELATION_ID_HEADER } from '../../common/middleware/correlation-id.middleware';

@Controller('pix')
@Roles('user', 'admin')
export class PixController {
  constructor(private readonly pixService: PixService) {}

  @Post('keys')
  @HttpCode(HttpStatus.CREATED)
  async createKey(
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<CreatedPixKeyResponse> {
    const parseResult = createPixKeySchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.pixService.createKey(
      parseResult.data,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  @Post('keys/:id/verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verifyKey(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<PixKeyResponse> {
    const parseResult = verifyPixKeySchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.pixService.verifyKey(
      id,
      parseResult.data,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  @Get('keys')
  async listKeys(
    @Query('accountId') accountId: string | undefined,
    @CurrentUser() user: UserProfile,
  ): Promise<PixKeyResponse[]> {
    if (!accountId) {
      throw new BadRequestException('Query parameter "accountId" is required');
    }
    return this.pixService.listKeys(accountId, user);
  }

  @Delete('keys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteKey(
    @Param('id') id: string,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<void> {
    await this.pixService.deleteKey(
      id,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }

  /**
   * Directory lookups are rate limited to make key enumeration expensive.
   */
  @Get('resolve')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async resolveKey(
    @Query('key') key: string | undefined,
    @CurrentUser() user: UserProfile,
  ): Promise<ResolvePixKeyResponse> {
    if (!key || key.length > 77) {
      throw new BadRequestException('Query parameter "key" is required');
    }
    return this.pixService.resolveKey(key, user);
  }

  @Post('transfers')
  @HttpCode(HttpStatus.CREATED)
  async transferByPix(
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<TransferResponse> {
    const parseResult = transferPixSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.pixService.transferByPix(
      parseResult.data,
      user,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }
}
