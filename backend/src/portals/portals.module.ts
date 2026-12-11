import { Module } from '@nestjs/common';
import { PortalsDataController } from './portals.controller';
import { PortalsRealtimeController } from './realtime/portals-realtime.controller';
import { DoubtsController } from './doubts/doubts.controller';
import { DurableEmailQueueService } from '../notifications/durable-email-queue.service';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [AiModule],
  controllers: [PortalsRealtimeController, DoubtsController, PortalsDataController],
  providers: [DurableEmailQueueService],
  exports: [DurableEmailQueueService],
})
export class PortalsDataModule {}
