import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Subject, Observable } from 'rxjs';

export interface RealtimeEvent {
  type: string;
  payload?: any;
  timestamp: string;
}

@Injectable()
export class RealtimeEventBusService implements OnModuleDestroy {
  private readonly events$ = new Subject<RealtimeEvent>();

  publish(type: string, payload?: any): void {
    this.events$.next({
      type,
      payload,
      timestamp: new Date().toISOString(),
    });
  }

  stream(): Observable<RealtimeEvent> {
    return this.events$.asObservable();
  }

  onModuleDestroy(): void {
    this.events$.complete();
  }
}
