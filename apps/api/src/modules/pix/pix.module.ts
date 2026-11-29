import { Module } from '@nestjs/common';
import { TransfersModule } from '../transfers/transfers.module';
import { PixService } from './pix.service';
import { PixController } from './pix.controller';

@Module({
  imports: [TransfersModule],
  controllers: [PixController],
  providers: [PixService],
})
export class PixModule {}
