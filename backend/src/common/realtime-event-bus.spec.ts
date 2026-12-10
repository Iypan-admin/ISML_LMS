import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RealtimeEvent } from './realtime-event-bus.service';

const { MockRedisClient, createdClients } = vi.hoisted(() => {
  const { EventEmitter: EE } = require('events') as typeof import('events');
  class HoistedMockRedisClient extends EE {
    subscribe = vi.fn().mockResolvedValue(1);
    publish = vi.fn().mockResolvedValue(1);
    connect = vi.fn().mockResolvedValue(undefined);
    quit = vi.fn().mockResolvedValue('OK');
  }
  const clients: HoistedMockRedisClient[] = [];
  return { MockRedisClient: HoistedMockRedisClient, createdClients: clients };
});

type MockRedisClient = InstanceType<typeof MockRedisClient>;

vi.mock('ioredis', () => {
  const MockRedis = vi.fn(function () {
    const client = new MockRedisClient();
    createdClients.push(client);
    return client;
  });
  return { default: MockRedis };
});

import { RealtimeEventBusService } from './realtime-event-bus.service';

describe('RealtimeEventBusService', () => {
  const originalEnv = {
    REDIS_URL: process.env.REDIS_URL,
    VITEST: process.env.VITEST,
    NODE_ENV: process.env.NODE_ENV,
  };

  beforeEach(() => {
    createdClients.length = 0;
  });

  afterEach(() => {
    if (originalEnv.REDIS_URL === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = originalEnv.REDIS_URL;

    if (originalEnv.VITEST === undefined) delete process.env.VITEST;
    else process.env.VITEST = originalEnv.VITEST;

    if (originalEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv.NODE_ENV;

    vi.restoreAllMocks();
  });

  function createBusWithRedis(): {
    bus: RealtimeEventBusService;
    pubClient: MockRedisClient;
    subClient: MockRedisClient;
  } {
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    delete process.env.VITEST;
    process.env.NODE_ENV = 'production';

    const bus = new RealtimeEventBusService();
    const [pubClient, subClient] = createdClients;
    return { bus, pubClient, subClient };
  }

  it('emits events locally via RxJS Subject when Redis is disabled', () => {
    delete process.env.REDIS_URL;
    const bus = new RealtimeEventBusService();
    const received: RealtimeEvent[] = [];
    const sub = bus.stream().subscribe((evt) => received.push(evt));

    expect(bus.getStatus()).toEqual({
      redisConfigured: false,
      pubReady: false,
      subReady: false,
      channel: 'isml:realtime:events',
    });

    bus.publish('COURSES_UPDATED', { courseId: 'c-1' });

    expect(createdClients).toHaveLength(0);
    expect(received).toHaveLength(1);
    expect(received[0].type).toBe('COURSES_UPDATED');
    expect(received[0].payload).toEqual({ courseId: 'c-1' });
    expect(() => new Date(received[0].timestamp).toISOString()).not.toThrow();

    sub.unsubscribe();
    bus.onModuleDestroy();
  });

  it('tracks ready/close/end lifecycle and re-subscribes on ready reconnects', () => {
    const { bus, pubClient, subClient } = createBusWithRedis();

    expect(bus.getStatus()).toEqual({
      redisConfigured: true,
      pubReady: false,
      subReady: false,
      channel: 'isml:realtime:events',
    });
    expect(subClient.subscribe).toHaveBeenCalledTimes(1);
    expect(subClient.subscribe).toHaveBeenCalledWith('isml:realtime:events');

    pubClient.emit('ready');
    subClient.emit('ready');
    expect(bus.getStatus()).toEqual({
      redisConfigured: true,
      pubReady: true,
      subReady: true,
      channel: 'isml:realtime:events',
    });
    expect(subClient.subscribe).toHaveBeenCalledTimes(2);

    pubClient.emit('close');
    subClient.emit('close');
    expect(bus.getStatus().pubReady).toBe(false);
    expect(bus.getStatus().subReady).toBe(false);

    // Reconnect should restore readiness and subscribe again
    pubClient.emit('ready');
    subClient.emit('ready');
    expect(bus.getStatus().pubReady).toBe(true);
    expect(bus.getStatus().subReady).toBe(true);
    expect(subClient.subscribe).toHaveBeenCalledTimes(3);

    pubClient.emit('end');
    subClient.emit('end');
    expect(bus.getStatus().pubReady).toBe(false);
    expect(bus.getStatus().subReady).toBe(false);

    bus.onModuleDestroy();
  });

  it('fans out via Redis Pub/Sub without duplicate local emit when subReady is true, and tolerates invalid JSON', () => {
    const { bus, pubClient, subClient } = createBusWithRedis();
    const received: RealtimeEvent[] = [];
    const sub = bus.stream().subscribe((evt) => received.push(evt));

    pubClient.emit('ready');
    subClient.emit('ready');

    bus.publish('BATCHES_UPDATED', { batchId: 'b-42' });

    // No synchronous duplicate local emit while subReady is true
    expect(received).toHaveLength(0);
    expect(pubClient.publish).toHaveBeenCalledTimes(1);
    const [channel, serialized] = pubClient.publish.mock.calls[0];
    expect(channel).toBe('isml:realtime:events');

    // Ignore unrelated channels and malformed JSON
    subClient.emit('message', 'other:channel', serialized);
    subClient.emit('message', 'isml:realtime:events', '{not-valid-json');
    expect(received).toHaveLength(0);

    // Deliver valid Pub/Sub message
    subClient.emit('message', 'isml:realtime:events', serialized);
    expect(received).toHaveLength(1);
    expect(received[0].type).toBe('BATCHES_UPDATED');
    expect(received[0].payload).toEqual({ batchId: 'b-42' });

    sub.unsubscribe();
    bus.onModuleDestroy();
  });

  it('falls back to local emit when subReady is true but pubClient.publish rejects', async () => {
    const { bus, pubClient, subClient } = createBusWithRedis();
    const received: RealtimeEvent[] = [];
    const sub = bus.stream().subscribe((evt) => received.push(evt));

    subClient.emit('ready');
    pubClient.publish.mockRejectedValueOnce(new Error('ECONNRESET'));

    bus.publish('APPROVAL_SUBMITTED', { id: 'appr-1' });
    await Promise.resolve();
    await Promise.resolve();

    expect(received).toHaveLength(1);
    expect(received[0].type).toBe('APPROVAL_SUBMITTED');
    expect(received[0].payload).toEqual({ id: 'appr-1' });

    sub.unsubscribe();
    bus.onModuleDestroy();
  });

  it('emits locally immediately when subReady is false and still attempts pubClient.publish without double-emitting', async () => {
    const { bus, pubClient } = createBusWithRedis();
    const received: RealtimeEvent[] = [];
    const sub = bus.stream().subscribe((evt) => received.push(evt));

    expect(bus.getStatus().subReady).toBe(false);
    pubClient.publish.mockRejectedValueOnce(new Error('Pub temporarily failed'));

    bus.publish('LIVE_CLASSES_UPDATED', { id: 'lc-9' });

    // Immediate local emit
    expect(received).toHaveLength(1);
    expect(received[0].type).toBe('LIVE_CLASSES_UPDATED');
    expect(pubClient.publish).toHaveBeenCalledTimes(1);

    // Even after publish rejection resolves, no second duplicate emit occurs
    await Promise.resolve();
    await Promise.resolve();
    expect(received).toHaveLength(1);

    sub.unsubscribe();
    bus.onModuleDestroy();
  });

  it('completes stream, quits Redis clients, and resets status on onModuleDestroy', () => {
    const { bus, pubClient, subClient } = createBusWithRedis();
    pubClient.emit('ready');
    subClient.emit('ready');

    const completed = vi.fn();
    bus.stream().subscribe({ complete: completed });

    bus.onModuleDestroy();

    expect(completed).toHaveBeenCalledTimes(1);
    expect(pubClient.quit).toHaveBeenCalledTimes(1);
    expect(subClient.quit).toHaveBeenCalledTimes(1);
    expect(bus.getStatus()).toEqual({
      redisConfigured: true,
      pubReady: false,
      subReady: false,
      channel: 'isml:realtime:events',
    });
  });
});
