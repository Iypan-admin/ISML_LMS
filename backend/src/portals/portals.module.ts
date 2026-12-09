import { Module } from '@nestjs/common';
import { PortalsDataController } from './portals.controller';
import { PortalsRealtimeController } from './realtime/portals-realtime.controller';
import { RealtimeEventBusService } from '../common/realtime-event-bus.service';
import { DurableEmailQueueService } from '../notifications/durable-email-queue.service';
import { RedisService } from '../common/redis.service';

@Module({
  controllers: [PortalsRealtimeController, PortalsDataController],
  providers: [RealtimeEventBusService, DurableEmailQueueService, RedisService],
  exports: [RealtimeEventBusService, DurableEmailQueueService, RedisService],
})
export class PortalsDataModule {}
