import { Module } from '@nestjs/common';
import { PortalsDataController } from './portals.controller';
import { PortalsRealtimeController } from './realtime/portals-realtime.controller';
import { RealtimeEventBusService } from '../common/realtime-event-bus.service';
import { DurableEmailQueueService } from '../notifications/durable-email-queue.service';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [AiModule],
  controllers: [PortalsRealtimeController, PortalsDataController],
  providers: [RealtimeEventBusService, DurableEmailQueueService],
  exports: [RealtimeEventBusService, DurableEmailQueueService],
})
export class PortalsDataModule {}
