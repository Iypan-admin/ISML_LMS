import { Module } from '@nestjs/common';
import { PortalsDataController } from './portals.controller';
import { PortalsRealtimeController } from './realtime/portals-realtime.controller';
import { RealtimeEventBusService } from '../common/realtime-event-bus.service';

@Module({
  controllers: [PortalsRealtimeController, PortalsDataController],
  providers: [RealtimeEventBusService],
  exports: [RealtimeEventBusService],
})
export class PortalsDataModule {}
