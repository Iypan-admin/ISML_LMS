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
  private subReady = false;
  private pubReady = false;

  constructor() {
    const url = process.env.REDIS_URL;
    if (url && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
      try {
        this.pubClient = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: true });
        this.subClient = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: true });

        this.pubClient.on('error', () => {});
        this.pubClient.on('ready', () => {
          this.pubReady = true;
        });
        this.pubClient.on('close', () => {
          this.pubReady = false;
        });
        this.pubClient.on('end', () => {
          this.pubReady = false;
        });

        this.subClient.on('error', () => {});
        this.subClient.on('ready', () => {
          this.subReady = true;
          this.subClient?.subscribe(REDIS_CHANNEL).catch(() => {});
        });
        this.subClient.on('close', () => {
          this.subReady = false;
        });
        this.subClient.on('end', () => {
          this.subReady = false;
        });

        this.subClient.subscribe(REDIS_CHANNEL).catch(() => {});
        this.subClient.on('message', (channel, message) => {
          if (channel !== REDIS_CHANNEL) return;
          try {
            const parsed = JSON.parse(message) as RealtimeEvent;
            this.events$.next(parsed);
          } catch {}
        });

        Promise.resolve(this.pubClient.connect?.()).catch(() => {});
      } catch {
        this.pubClient = null;
        this.subClient = null;
        this.pubReady = false;
        this.subReady = false;
      }
    }
  }

  publish(type: string, payload?: any): void {
    const evt: RealtimeEvent = {
      type,
      payload,
      timestamp: new Date().toISOString(),
    };
    if (this.pubClient && this.subReady) {
      this.pubClient.publish(REDIS_CHANNEL, JSON.stringify(evt)).catch(() => {
        this.events$.next(evt);
      });
    } else {
      this.events$.next(evt);
      if (this.pubClient) {
        this.pubClient.publish(REDIS_CHANNEL, JSON.stringify(evt)).catch(() => {});
      }
    }
  }

  stream(): Observable<RealtimeEvent> {
    return this.events$.asObservable();
  }

  getStatus(): { redisConfigured: boolean; pubReady: boolean; subReady: boolean; channel: string } {
    return {
      redisConfigured: Boolean(this.pubClient && this.subClient),
      pubReady: this.pubReady,
      subReady: this.subReady,
      channel: REDIS_CHANNEL,
    };
  }

  onModuleDestroy(): void {
    this.pubReady = false;
    this.subReady = false;
    this.events$.complete();
    this.pubClient?.quit().catch(() => {});
    this.subClient?.quit().catch(() => {});
  }
}
