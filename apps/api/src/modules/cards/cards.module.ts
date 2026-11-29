import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { OutboxModule } from '../outbox/outbox.module';
import { LedgerModule } from '../ledger/ledger.module';
import { CardsService } from './cards.service';
import { CardsController } from './cards.controller';

@Module({
  imports: [AuditModule, OutboxModule, LedgerModule],
  controllers: [CardsController],
  providers: [CardsService],
})
export class CardsModule {}
