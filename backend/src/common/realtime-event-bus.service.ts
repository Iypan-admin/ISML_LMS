import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Subject, Observable } from 'rxjs';
import Redis from 'ioredis';

export interface RealtimeEvent {
  type: string;
  payload?: any;
  timestamp: string;
}

const REDIS_CHANNEL = 'isml:realtime:events';

@Injectable()
export class RealtimeEventBusService implements OnModuleDestroy {
  private readonly events$ = new Subject<RealtimeEvent>();
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;

  constructor() {
    const url = process.env.REDIS_URL;
    if (url && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
      try {
        this.pubClient = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: true });
        this.subClient = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: true });

        this.pubClient.on('error', () => {});
        this.subClient.on('error', () => {});

        this.subClient.subscribe(REDIS_CHANNEL).catch(() => {});
        this.subClient.on('message', (channel, message) => {
          if (channel !== REDIS_CHANNEL) return;
          try {
            const parsed = JSON.parse(message) as RealtimeEvent;
            this.events$.next(parsed);
          } catch {}
        });
      } catch {
        this.pubClient = null;
        this.subClient = null;
      }
    }
  }

  publish(type: string, payload?: any): void {
    const evt: RealtimeEvent = {
      type,
      payload,
      timestamp: new Date().toISOString(),
    };
    if (this.pubClient) {
      this.pubClient.publish(REDIS_CHANNEL, JSON.stringify(evt)).catch(() => {
        this.events$.next(evt);
      });
    } else {
      this.events$.next(evt);
    }
  }

  stream(): Observable<RealtimeEvent> {
    return this.events$.asObservable();
  }

  onModuleDestroy(): void {
    this.events$.complete();
    this.pubClient?.quit().catch(() => {});
    this.subClient?.quit().catch(() => {});
  }
}
