import { Module } from '@nestjs/common';
import { OnboardingController } from './onboarding.controller';
import { OnboardCustomerUseCase } from './onboarding.use-case';

@Module({
  controllers: [OnboardingController],
  providers: [OnboardCustomerUseCase],
})
export class OnboardingModule {}
