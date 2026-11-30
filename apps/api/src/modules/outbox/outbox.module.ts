import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxService } from './outbox.service';
import { OUTBOX_SETTINGS, outboxSettingsFromConfig } from './outbox-settings';

@Global()
@Module({
  providers: [
    {
      provide: OUTBOX_SETTINGS,
      inject: [ConfigService],
      useFactory: outboxSettingsFromConfig,
    },
    OutboxService,
  ],
  exports: [OUTBOX_SETTINGS, OutboxService],
})
export class OutboxModule {}
