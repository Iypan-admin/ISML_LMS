import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BulkheadRejectedError,
  CircuitOpenError,
  ResilienceService,
  UpstreamHttpError,
  UpstreamTimeoutError,
  fetchWithTimeout,
} from './resilience.service';
import { RedisService } from './redis.service';
import { StructuredLoggerService } from './structured-logger.service';

describe('fetchWithTimeout', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns Response and clears timeout when fetch resolves in time', async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const mockResponse = new Response(JSON.stringify({ ok: true }), {
      status: 200,
    });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(mockResponse);

    const res = await fetchWithTimeout(
      'https://upstream.example/data',
      { method: 'GET' },
      500,
    );

    expect(res).toBe(mockResponse);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, initPassed] = fetchSpy.mock.calls[0];
    expect(initPassed?.signal).toBeInstanceOf(AbortSignal);
    expect(initPassed?.signal?.aborted).toBe(false);
    expect(clearTimeoutSpy).toHaveBeenCalled();
  });

  it('aborts cleanly via AbortController and throws UpstreamTimeoutError on timeout', async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');

    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      capturedSignal = init?.signal as AbortSignal;
      return new Promise<Response>((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    });

    const promise = fetchWithTimeout(
      'https://upstream.example/slow',
      { method: 'POST' },
      250,
    );
    const expectation = expect(promise).rejects.toThrow(UpstreamTimeoutError);

    await vi.advanceTimersByTimeAsync(250);
    await expectation;

    expect(capturedSignal?.aborted).toBe(true);
    expect(clearTimeoutSpy).toHaveBeenCalled();
  });

  it('throws UpstreamTimeoutError when fetch rejects directly with AbortError', async () => {
    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(abortErr);

    await expect(
      fetchWithTimeout('https://upstream.example/abort', {}, 1000),
    ).rejects.toBeInstanceOf(UpstreamTimeoutError);
  });

  it('rethrows non-abort network errors untouched', async () => {
    const netErr = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ECONNREFUSED' },
    });
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(netErr);

    await expect(
      fetchWithTimeout('https://upstream.example/down', {}, 1000),
    ).rejects.toBe(netErr);
  });
});

describe('ResilienceService', () => {
  let redisMock: { set: ReturnType<typeof vi.fn> };
  let loggerMock: {
    log: ReturnType<typeof vi.fn>;
    warn: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
    debug: ReturnType<typeof vi.fn>;
  };
  let service: ResilienceService;

  beforeEach(() => {
    redisMock = {
      set: vi.fn().mockResolvedValue(undefined),
    };
    loggerMock = {
      log: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
    };
    service = new ResilienceService(
      redisMock as unknown as RedisService,
      loggerMock as unknown as StructuredLoggerService,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('Exponential backoff + jitter & retry policy', () => {
    it('retries HTTP 429 and 503 with exponential backoff + jitter and succeeds', async () => {
      vi.useFakeTimers();
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
        .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        );

      const promise = service.executeFetch(
        'openai',
        'https://api.openai.com/v1/chat',
        { method: 'POST' },
        {
          maxRetries: 2,
          initialDelayMs: 100,
          maxDelayMs: 1000,
          timeoutMs: 2000,
        },
      );

      await vi.advanceTimersByTimeAsync(1000);
      const res = await promise;

      expect(res.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(3);

      // Backoff sleeps (ignore attempt timeout timers which are 2000ms)
      const sleepDelays = setTimeoutSpy.mock.calls
        .map((call) => call[1] as number)
        .filter((ms) => ms < 2000);
      // retry 0: 100 * 2^0 = 100, equal jitter at 0.5 => 75ms
      // retry 1: 100 * 2^1 = 200, equal jitter at 0.5 => 150ms
      expect(sleepDelays).toEqual([75, 150]);
    });

    it('retries UpstreamTimeoutError up to maxRetries', async () => {
      vi.useFakeTimers();
      const fn = vi
        .fn()
        .mockRejectedValueOnce(new UpstreamTimeoutError('gemini', 500))
        .mockRejectedValueOnce(new UpstreamTimeoutError('gemini', 500))
        .mockResolvedValueOnce('recovered');

      const promise = service.execute('gemini', fn, {
        maxRetries: 2,
        initialDelayMs: 50,
        maxDelayMs: 500,
        timeoutMs: 5000,
      });

      await vi.advanceTimersByTimeAsync(1000);
      await expect(promise).resolves.toBe('recovered');
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it.each([400, 401, 403, 404])(
      'does NOT retry HTTP %i in executeFetch and returns the Response',
      async (status) => {
        const fetchSpy = vi
          .spyOn(globalThis, 'fetch')
          .mockResolvedValue(new Response('client error', { status }));

        const res = await service.executeFetch(
          'razorpay',
          'https://api.razorpay.com/v1/orders',
          {},
          { maxRetries: 2, initialDelayMs: 10 },
        );

        expect(res.status).toBe(status);
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(service.getCircuitSnapshots()[0]?.failures).toBe(0);
      },
    );

    it.each([400, 401, 404])(
      'does NOT retry errors with status %i thrown from fn',
      async (status) => {
        const err = Object.assign(new Error(`HTTP ${status}`), { status });
        const fn = vi.fn().mockRejectedValue(err);

        await expect(
          service.execute('livekit', fn, {
            maxRetries: 2,
            initialDelayMs: 10,
          }),
        ).rejects.toBe(err);

        expect(fn).toHaveBeenCalledTimes(1);
      },
    );

    it('exhausts maxRetries on persistent 503 and throws UpstreamHttpError', async () => {
      vi.useFakeTimers();
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async () => new Response('down', { status: 503 }));

      const promise = service.executeFetch(
        'smtp',
        'https://mail.example/send',
        {},
        { maxRetries: 2, initialDelayMs: 20, maxDelayMs: 100 },
      );
      const expectation = expect(promise).rejects.toBeInstanceOf(
        UpstreamHttpError,
      );

      await vi.advanceTimersByTimeAsync(500);
      await expectation;
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });
  });

  describe('Circuit Breaker state machine', () => {
    it('transitions CLOSED -> OPEN -> HALF_OPEN -> CLOSED and fast-fails while OPEN', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-10T18:00:00.000Z'));

      const failingFn = vi
        .fn()
        .mockRejectedValue(new UpstreamHttpError('openai', 503));

      // 3 failures reach threshold=3 -> OPEN
      for (let i = 0; i < 3; i++) {
        await expect(
          service.execute('openai', failingFn, {
            failureThreshold: 3,
            cooldownMs: 30_000,
            maxRetries: 0,
          }),
        ).rejects.toBeInstanceOf(UpstreamHttpError);
      }

      const openSnap = service
        .getCircuitSnapshots()
        .find((s) => s.provider === 'openai');
      expect(openSnap).toMatchObject({
        provider: 'openai',
        state: 'OPEN',
        failures: 3,
        activeConcurrent: 0,
      });
      expect(openSnap?.openedAt).toBe(Date.now());

      // While OPEN, fast-fail without invoking fn
      failingFn.mockClear();
      await vi.advanceTimersByTimeAsync(5_000);
      try {
        await service.execute('openai', failingFn, {
          failureThreshold: 3,
          cooldownMs: 30_000,
          maxRetries: 0,
        });
        expect.unreachable('Expected CircuitOpenError');
      } catch (err) {
        expect(err).toBeInstanceOf(CircuitOpenError);
        const openErr = err as CircuitOpenError;
        expect(openErr.provider).toBe('openai');
        expect(openErr.retryAfterMs).toBe(25_000);
      }
      expect(failingFn).not.toHaveBeenCalled();

      // Advance past remaining cooldown (25_000ms) -> HALF_OPEN -> probe succeeds -> CLOSED
      await vi.advanceTimersByTimeAsync(25_000);
      const recoveringFn = vi.fn().mockResolvedValue('healthy');

      await expect(
        service.execute('openai', recoveringFn, {
          failureThreshold: 3,
          cooldownMs: 30_000,
          maxRetries: 0,
        }),
      ).resolves.toBe('healthy');
      expect(recoveringFn).toHaveBeenCalledTimes(1);

      const closedSnap = service
        .getCircuitSnapshots()
        .find((s) => s.provider === 'openai');
      expect(closedSnap).toEqual({
        provider: 'openai',
        state: 'CLOSED',
        failures: 0,
        activeConcurrent: 0,
        openedAt: null,
      });
    });

    it('transitions HALF_OPEN -> OPEN on probe failure and limits halfOpenMaxProbes', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-10T18:00:00.000Z'));

      const failingFn = vi
        .fn()
        .mockRejectedValue(new UpstreamHttpError('claude', 500));

      for (let i = 0; i < 2; i++) {
        await expect(
          service.execute('claude', failingFn, {
            failureThreshold: 2,
            cooldownMs: 10_000,
            maxRetries: 0,
          }),
        ).rejects.toBeInstanceOf(UpstreamHttpError);
      }

      // Advance past cooldown to enter HALF_OPEN
      await vi.advanceTimersByTimeAsync(10_000);

      let rejectProbe!: (err: Error) => void;
      const slowProbeFn = vi.fn(
        () =>
          new Promise<string>((_resolve, reject) => {
            rejectProbe = reject;
          }),
      );

      const probePromise = service.execute('claude', slowProbeFn, {
        failureThreshold: 2,
        cooldownMs: 10_000,
        halfOpenMaxProbes: 1,
        maxRetries: 0,
      });

      // Concurrent second call while 1 probe is in-flight must fail fast with CircuitOpenError
      await expect(
        service.execute('claude', vi.fn().mockResolvedValue('ok'), {
          failureThreshold: 2,
          cooldownMs: 10_000,
          halfOpenMaxProbes: 1,
          maxRetries: 0,
        }),
      ).rejects.toBeInstanceOf(CircuitOpenError);

      // Probe fails -> transitions HALF_OPEN -> OPEN
      rejectProbe(new UpstreamHttpError('claude', 502));
      await expect(probePromise).rejects.toBeInstanceOf(UpstreamHttpError);

      const snap = service
        .getCircuitSnapshots()
        .find((s) => s.provider === 'claude');
      expect(snap?.state).toBe('OPEN');
      expect(snap?.activeConcurrent).toBe(0);

      // Next call immediately rejects with CircuitOpenError
      await expect(
        service.execute('claude', vi.fn().mockResolvedValue('ok'), {
          failureThreshold: 2,
          cooldownMs: 10_000,
          maxRetries: 0,
        }),
      ).rejects.toBeInstanceOf(CircuitOpenError);
    });
  });

  describe('Bulkhead concurrency limit', () => {
    it('rejects excess concurrent calls with BulkheadRejectedError and cleans up slots', async () => {
      let resolveFirst!: (val: string) => void;
      let resolveSecond!: (val: string) => void;

      const first = service.execute(
        'livekit',
        () =>
          new Promise<string>((resolve) => {
            resolveFirst = resolve;
          }),
        { maxConcurrent: 2, maxRetries: 0 },
      );

      const second = service.execute(
        'livekit',
        () =>
          new Promise<string>((resolve) => {
            resolveSecond = resolve;
          }),
        { maxConcurrent: 2, maxRetries: 0 },
      );

      expect(
        service.getCircuitSnapshots().find((s) => s.provider === 'livekit')
          ?.activeConcurrent,
      ).toBe(2);

      // Third concurrent call exceeds maxConcurrent=2
      const overflowFn = vi.fn().mockResolvedValue('never');
      await expect(
        service.execute('livekit', overflowFn, {
          maxConcurrent: 2,
          maxRetries: 0,
        }),
      ).rejects.toBeInstanceOf(BulkheadRejectedError);
      expect(overflowFn).not.toHaveBeenCalled();

      // Provider isolation: another provider is unaffected
      await expect(
        service.execute('razorpay', async () => 'ok', { maxConcurrent: 1 }),
      ).resolves.toBe('ok');

      // Bulkhead rejections must not trip the circuit breaker
      expect(
        service.getCircuitSnapshots().find((s) => s.provider === 'livekit'),
      ).toMatchObject({
        state: 'CLOSED',
        failures: 0,
        activeConcurrent: 2,
      });

      resolveFirst('one');
      resolveSecond('two');
      await expect(Promise.all([first, second])).resolves.toEqual([
        'one',
        'two',
      ]);

      expect(
        service.getCircuitSnapshots().find((s) => s.provider === 'livekit')
          ?.activeConcurrent,
      ).toBe(0);

      // Slot freed -> new call succeeds
      await expect(
        service.execute('livekit', async () => 'three', {
          maxConcurrent: 2,
          maxRetries: 0,
        }),
      ).resolves.toBe('three');
    });
  });

  describe('Redis circuit state sync', () => {
    it('syncs open/close transitions to cb:state:<provider> without blocking or throwing on Redis errors', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-10T18:00:00.000Z'));

      // First failure opens circuit; Redis rejects asynchronously
      redisMock.set.mockRejectedValueOnce(new Error('ECONNRESET'));

      await expect(
        service.execute(
          'deepgram',
          () => Promise.reject(new UpstreamHttpError('deepgram', 503)),
          { failureThreshold: 1, cooldownMs: 15_000, maxRetries: 0 },
        ),
      ).rejects.toBeInstanceOf(UpstreamHttpError);

      expect(redisMock.set).toHaveBeenCalledWith(
        'cb:state:deepgram',
        expect.stringContaining('"state":"OPEN"'),
        60,
      );

      // Flush microtask queue so the async rejection catch handler executes
      await Promise.resolve();
      await Promise.resolve();
      expect(loggerMock.warn).toHaveBeenCalled();

      // Advance past cooldown -> HALF_OPEN -> CLOSED; Redis throws synchronously
      await vi.advanceTimersByTimeAsync(15_000);
      redisMock.set.mockImplementation(() => {
        throw new Error('Redis sync synchronous failure');
      });

      await expect(
        service.execute('deepgram', async () => 'ok', {
          failureThreshold: 1,
          cooldownMs: 15_000,
          maxRetries: 0,
        }),
      ).resolves.toBe('ok');

      expect(
        service.getCircuitSnapshots().find((s) => s.provider === 'deepgram')
          ?.state,
      ).toBe('CLOSED');
    });
  });
});
