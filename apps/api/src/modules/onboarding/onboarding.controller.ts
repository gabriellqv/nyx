import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { onboardingRequestSchema, type OnboardingResponse, type UserProfile } from '@nyx/contracts';
import { CurrentUser } from '../auth/infrastructure/decorators/auth.decorators';
import { createAuditRequestContext } from '../audit/audit.service';
import { CORRELATION_ID_HEADER } from '../../common/middleware/correlation-id.middleware';
import { OnboardCustomerUseCase } from './onboarding.use-case';

@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly onboardCustomer: OnboardCustomerUseCase) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async onboard(
    @Body() body: unknown,
    @CurrentUser() user: UserProfile,
    @Ip() ipAddress: string,
    @Headers(CORRELATION_ID_HEADER) correlationId?: string,
  ): Promise<OnboardingResponse> {
    const parseResult = onboardingRequestSchema.safeParse(body);
    if (!parseResult.success) {
      throw new BadRequestException(parseResult.error.format());
    }
    return this.onboardCustomer.execute(
      user,
      parseResult.data,
      createAuditRequestContext(user.id, ipAddress, correlationId),
    );
  }
}
