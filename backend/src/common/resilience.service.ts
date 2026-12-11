import { Injectable, Optional } from '@nestjs/common';
import { AlertingService } from './alerting.service';
import { RedisService } from './redis.service';
import { StructuredLoggerService } from './structured-logger.service';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface ResilienceExecuteOptions {
  timeoutMs?: number;
  maxRetries?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  failureThreshold?: number;
  cooldownMs?: number;
  halfOpenMaxProbes?: number;
  maxConcurrent?: number;
  shouldRetry?: (err: any) => boolean;
}

export interface CircuitSnapshot {
  provider: string;
  state: CircuitState;
  failures: number;
  activeConcurrent: number;
  openedAt: number | null;
}

export class UpstreamTimeoutError extends Error {
  readonly target: string;
  readonly timeoutMs: number;

  constructor(target: string, timeoutMs: number, message?: string) {
    super(
      message ||
        `Upstream request to "${target}" timed out after ${timeoutMs}ms`,
    );
    this.name = 'UpstreamTimeoutError';
    this.target = target;
    this.timeoutMs = timeoutMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class CircuitOpenError extends Error {
  readonly provider: string;
  readonly retryAfterMs: number;

  constructor(provider: string, retryAfterMs: number) {
    super(
      `Circuit breaker is OPEN for provider "${provider}" (retry after ${retryAfterMs}ms)`,
    );
    this.name = 'CircuitOpenError';
    this.provider = provider;
    this.retryAfterMs = retryAfterMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BulkheadRejectedError extends Error {
  readonly provider: string;
  readonly activeConcurrent: number;
  readonly maxConcurrent: number;

  constructor(
    provider: string,
    activeConcurrent: number,
    maxConcurrent: number,
  ) {
    super(
      `Bulkhead limit reached for provider "${provider}" (${activeConcurrent}/${maxConcurrent} active)`,
    );
    this.name = 'BulkheadRejectedError';
    this.provider = provider;
    this.activeConcurrent = activeConcurrent;
    this.maxConcurrent = maxConcurrent;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class UpstreamHttpError extends Error {
  readonly provider: string;
  readonly status: number;
  readonly response?: Response;
  readonly retryAfterMs?: number;

  constructor(
    provider: string,
    status: number,
    message?: string,
    response?: Response,
    retryAfterMs?: number,
  ) {
    super(message || `Upstream "${provider}" responded with HTTP ${status}`);
    this.name = 'UpstreamHttpError';
    this.provider = provider;
    this.status = status;
    this.response = response;
    this.retryAfterMs = retryAfterMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_INITIAL_DELAY_MS = 200;
const DEFAULT_MAX_DELAY_MS = 5_000;
const DEFAULT_FAILURE_THRESHOLD = 5;
const DEFAULT_COOLDOWN_MS = 30_000;
const DEFAULT_HALF_OPEN_MAX_PROBES = 1;

const RETRYABLE_NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ECONNABORTED',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

interface ProviderCircuitEntry {
  provider: string;
  state: CircuitState;
  failures: number;
  activeConcurrent: number;
  openedAt: number | null;
  halfOpenInFlight: number;
}

function extractHttpStatus(err: any): number | undefined {
  if (!err || typeof err !== 'object') {
    return undefined;
  }
  if (typeof err.status === 'number') {
    return err.status;
  }
  if (typeof err.statusCode === 'number') {
    return err.statusCode;
  }
  if (typeof err.response?.status === 'number') {
    return err.response.status;
  }
  if (typeof err.getStatus === 'function') {
    const status = err.getStatus();
    if (typeof status === 'number') {
      return status;
    }
  }
  return undefined;
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function isClientHttpStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

function hasRetryableNetworkCode(err: any): boolean {
  const code = err?.code ?? err?.cause?.code;
  return typeof code === 'string' && RETRYABLE_NETWORK_CODES.has(code);
}

export function isRetryableError(err: any): boolean {
  if (!err) {
    return false;
  }
  if (err instanceof CircuitOpenError || err instanceof BulkheadRejectedError) {
    return false;
  }
  if (
    err instanceof UpstreamTimeoutError ||
    err?.name === 'AbortError' ||
    err?.name === 'TimeoutError'
  ) {
    return true;
  }

  const status = extractHttpStatus(err);
  if (status !== undefined) {
    return isRetryableHttpStatus(status);
  }

  if (hasRetryableNetworkCode(err)) {
    return true;
  }

  if (
    err?.name === 'TypeError' &&
    typeof err?.message === 'string' &&
    /fetch|network|socket|connect|timeout/i.test(err.message)
  ) {
    return true;
  }

  return err?.retryable === true;
}

function shouldCountAsCircuitFailure(err: any): boolean {
  if (err instanceof CircuitOpenError || err instanceof BulkheadRejectedError) {
    return false;
  }
  const status = extractHttpStatus(err);
  if (status !== undefined && isClientHttpStatus(status)) {
    return false;
  }
  return true;
}

function parseRetryAfterMs(headerValue: string | null | undefined): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const trimmed = headerValue.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds * 1000);
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isFinite(timestamp)) {
    return Math.max(0, timestamp - Date.now());
  }
  return undefined;
}

function computeBackoffDelayMs(
  retryIndex: number,
  initialDelayMs: number,
  maxDelayMs: number,
  err: any,
): number {
  const exponential = Math.min(
    maxDelayMs,
    initialDelayMs * Math.pow(2, retryIndex),
  );
  // Equal jitter: [0.5 * exponential, exponential]
  const jittered = Math.round(
    exponential * 0.5 + Math.random() * exponential * 0.5,
  );
  const retryAfterMs =
    typeof err?.retryAfterMs === 'number' && err.retryAfterMs >= 0
      ? err.retryAfterMs
      : 0;
  return Math.min(maxDelayMs, Math.max(jittered, retryAfterMs));
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function combineSignals(
  primary?: AbortSignal | null,
  secondary?: AbortSignal | null,
): AbortSignal | undefined {
  if (!primary) return secondary ?? undefined;
  if (!secondary) return primary;
  if (typeof (AbortSignal as any).any === 'function') {
    return (AbortSignal as any).any([primary, secondary]);
  }
  return secondary;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init?.signal;
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort((externalSignal as any)?.reason);
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      const reason = (externalSignal as any).reason;
      if (reason instanceof UpstreamTimeoutError) {
        throw reason;
      }
      throw new UpstreamTimeoutError(url, timeoutMs, 'Request aborted');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const fetchPromise = Promise.resolve().then(() =>
    fetch(url, {
      ...init,
      signal: controller.signal,
    }),
  );
  // Prevent unhandled rejection if timeout settles first
  fetchPromise.catch(() => {});

  const racePromises: Array<Promise<Response>> = [fetchPromise];

  if (Number.isFinite(timeoutMs) && timeoutMs >= 0) {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        const timeoutErr = new UpstreamTimeoutError(url, timeoutMs);
        controller.abort(timeoutErr);
        reject(timeoutErr);
      }, timeoutMs);
    });
    racePromises.push(timeoutPromise);
  }

  try {
    return await Promise.race(racePromises);
  } catch (err: any) {
    if (
      err instanceof UpstreamTimeoutError ||
      timedOut ||
      err?.name === 'AbortError' ||
      err?.name === 'TimeoutError'
    ) {
      throw new UpstreamTimeoutError(url, timeoutMs, err?.message);
    }
    throw err;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

@Injectable()
export class ResilienceService {
  private readonly circuits = new Map<string, ProviderCircuitEntry>();

  constructor(
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly alerting?: AlertingService,
  ) {}

  async execute<T>(
    provider: string,
    fn: (signal: AbortSignal) => Promise<T>,
    options?: ResilienceExecuteOptions,
  ): Promise<T> {
    const entry = this.getOrCreateEntry(provider);
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxRetries = Math.max(0, options?.maxRetries ?? DEFAULT_MAX_RETRIES);
    const initialDelayMs = Math.max(
      0,
      options?.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS,
    );
    const maxDelayMs = Math.max(
      initialDelayMs,
      options?.maxDelayMs ?? DEFAULT_MAX_DELAY_MS,
    );
    const failureThreshold = Math.max(
      1,
      options?.failureThreshold ?? DEFAULT_FAILURE_THRESHOLD,
    );
    const cooldownMs = Math.max(0, options?.cooldownMs ?? DEFAULT_COOLDOWN_MS);
    const halfOpenMaxProbes = Math.max(
      1,
      options?.halfOpenMaxProbes ?? DEFAULT_HALF_OPEN_MAX_PROBES,
    );
    const maxConcurrent = options?.maxConcurrent ?? Number.POSITIVE_INFINITY;

    const now = Date.now();
    if (entry.state === 'OPEN') {
      const elapsed = entry.openedAt !== null ? now - entry.openedAt : 0;
      if (elapsed < cooldownMs) {
        throw new CircuitOpenError(provider, Math.max(0, cooldownMs - elapsed));
      }
      entry.state = 'HALF_OPEN';
      entry.halfOpenInFlight = 0;
      this.syncCircuitStateToRedis(provider, entry, cooldownMs);
    }

    if (
      entry.state === 'HALF_OPEN' &&
      entry.halfOpenInFlight >= halfOpenMaxProbes
    ) {
      throw new CircuitOpenError(provider, cooldownMs);
    }

    if (entry.activeConcurrent >= maxConcurrent) {
      throw new BulkheadRejectedError(
        provider,
        entry.activeConcurrent,
        maxConcurrent,
      );
    }

    const isHalfOpenProbe = entry.state === 'HALF_OPEN';
    entry.activeConcurrent += 1;
    if (isHalfOpenProbe) {
      entry.halfOpenInFlight += 1;
    }

    try {
      let lastError: any;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const result = await this.runAttemptWithTimeout(
            provider,
            fn,
            timeoutMs,
          );
          this.recordSuccess(provider, entry, cooldownMs);
          return result;
        } catch (err: any) {
          lastError = err;

          if (
            err instanceof CircuitOpenError ||
            err instanceof BulkheadRejectedError
          ) {
            throw err;
          }

          const retryAllowed = options?.shouldRetry
            ? options.shouldRetry(err)
            : isRetryableError(err);

          if (!retryAllowed || attempt >= maxRetries) {
            break;
          }

          const delayMs = computeBackoffDelayMs(
            attempt,
            initialDelayMs,
            maxDelayMs,
            err,
          );
          await sleep(delayMs);

          if ((entry.state as CircuitState) === 'OPEN') {
            break;
          }
        }
      }

      if (shouldCountAsCircuitFailure(lastError)) {
        this.recordFailure(
          provider,
          entry,
          failureThreshold,
          cooldownMs,
          isHalfOpenProbe,
        );
      }
      throw lastError;
    } finally {
      entry.activeConcurrent = Math.max(0, entry.activeConcurrent - 1);
      if (isHalfOpenProbe) {
        entry.halfOpenInFlight = Math.max(0, entry.halfOpenInFlight - 1);
      }
    }
  }

  async executeFetch(
    provider: string,
    url: string,
    init: RequestInit = {},
    options?: ResilienceExecuteOptions,
  ): Promise<Response> {
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    return this.execute(
      provider,
      async (signal) => {
        const mergedSignal = combineSignals(init?.signal, signal);
        const response = await fetchWithTimeout(
          url,
          { ...init, signal: mergedSignal },
          timeoutMs,
        );
        if (
          response.status === 408 ||
          response.status === 429 ||
          response.status >= 500
        ) {
          const retryAfterMs = parseRetryAfterMs(
            response.headers?.get?.('retry-after'),
          );
          throw new UpstreamHttpError(
            provider,
            response.status,
            `Upstream "${provider}" responded with HTTP ${response.status}`,
            response,
            retryAfterMs,
          );
        }
        return response;
      },
      options,
    );
  }

  async fetchJsonOrResponse(
    provider: string,
    url: string,
    init: RequestInit = {},
    options?: ResilienceExecuteOptions,
  ): Promise<Response> {
    return this.executeFetch(provider, url, init, options);
  }

  getCircuitSnapshots(): CircuitSnapshot[] {
    return Array.from(this.circuits.values()).map((entry) => ({
      provider: entry.provider,
      state: entry.state,
      failures: entry.failures,
      activeConcurrent: entry.activeConcurrent,
      openedAt: entry.openedAt,
    }));
  }

  resetCircuit(provider?: string): void {
    if (provider) {
      this.circuits.delete(provider);
      return;
    }
    this.circuits.clear();
  }

  private getOrCreateEntry(provider: string): ProviderCircuitEntry {
    let entry = this.circuits.get(provider);
    if (!entry) {
      entry = {
        provider,
        state: 'CLOSED',
        failures: 0,
        activeConcurrent: 0,
        openedAt: null,
        halfOpenInFlight: 0,
      };
      this.circuits.set(provider, entry);
    }
    return entry;
  }

  private async runAttemptWithTimeout<T>(
    provider: string,
    fn: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
  ): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;

    const attemptPromise = Promise.resolve().then(() => fn(controller.signal));
    // Prevent unhandled rejection if timeout wins the race
    attemptPromise.catch(() => {});

    const racePromises: Array<Promise<T>> = [attemptPromise];

    if (Number.isFinite(timeoutMs) && timeoutMs >= 0) {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          const timeoutErr = new UpstreamTimeoutError(provider, timeoutMs);
          controller.abort(timeoutErr);
          reject(timeoutErr);
        }, timeoutMs);
      });
      racePromises.push(timeoutPromise);
    }

    try {
      return await Promise.race(racePromises);
    } catch (err: any) {
      if (
        err instanceof UpstreamTimeoutError ||
        timedOut ||
        err?.name === 'AbortError' ||
        err?.name === 'TimeoutError'
      ) {
        throw new UpstreamTimeoutError(provider, timeoutMs, err?.message);
      }
      throw err;
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  private recordSuccess(
    provider: string,
    entry: ProviderCircuitEntry,
    cooldownMs: number,
  ): void {
    const stateChanged = entry.state !== 'CLOSED';
    entry.state = 'CLOSED';
    entry.failures = 0;
    entry.openedAt = null;
    entry.halfOpenInFlight = 0;

    if (stateChanged) {
      this.logger?.log(
        `Circuit breaker closed for provider "${provider}"`,
        { provider, state: entry.state },
        'ResilienceService',
      );
      this.syncCircuitStateToRedis(provider, entry, cooldownMs);
    }
  }

  private recordFailure(
    provider: string,
    entry: ProviderCircuitEntry,
    failureThreshold: number,
    cooldownMs: number,
    wasHalfOpenProbe: boolean,
  ): void {
    if (wasHalfOpenProbe || entry.state === 'HALF_OPEN') {
      const wasOpen = entry.state === 'OPEN';
      entry.state = 'OPEN';
      entry.failures = Math.max(entry.failures + 1, failureThreshold);
      entry.openedAt = Date.now();
      entry.halfOpenInFlight = 0;
      this.logger?.warn(
        `Circuit breaker re-opened for provider "${provider}" after half-open failure`,
        { provider, state: entry.state, failures: entry.failures },
        'ResilienceService',
      );
      this.syncCircuitStateToRedis(provider, entry, cooldownMs);
      if (!wasOpen) {
        this.emitCircuitOpenAlert(provider, entry.failures, cooldownMs);
      }
      return;
    }

    entry.failures += 1;
    if (entry.failures >= failureThreshold && entry.state !== 'OPEN') {
      entry.state = 'OPEN';
      entry.openedAt = Date.now();
      this.logger?.warn(
        `Circuit breaker opened for provider "${provider}"`,
        {
          provider,
          state: entry.state,
          failures: entry.failures,
          failureThreshold,
        },
        'ResilienceService',
      );
      this.syncCircuitStateToRedis(provider, entry, cooldownMs);
      this.emitCircuitOpenAlert(provider, entry.failures, cooldownMs);
    }
  }

  private emitCircuitOpenAlert(
    provider: string,
    failures: number,
    cooldownMs: number,
  ): void {
    if (!this.alerting) {
      return;
    }
    void Promise.resolve(
      this.alerting.emitAlert({
        severity: 'CRITICAL',
        code: 'CIRCUIT_OPEN',
        source: provider,
        message: `Circuit breaker opened for ${provider}`,
        metadata: { failures, cooldownMs },
      }),
    ).catch(() => {});
  }

  private syncCircuitStateToRedis(
    provider: string,
    entry: ProviderCircuitEntry,
    cooldownMs: number,
  ): void {
    if (!this.redisService) {
      return;
    }

    const key = `cb:state:${provider}`;
    const payload = JSON.stringify({
      state: entry.state,
      failures: entry.failures,
      openedAt: entry.openedAt,
      updatedAt: Date.now(),
    });
    const ttlSeconds = Math.max(60, Math.ceil((cooldownMs * 2) / 1000));

    try {
      Promise.resolve(this.redisService.set(key, payload, ttlSeconds)).catch(
        (err) => {
          this.logger?.warn(
            `Failed to sync circuit state to Redis for "${provider}"`,
            { provider, key, error: err?.message || String(err) },
            'ResilienceService',
          );
        },
      );
    } catch (err: any) {
      this.logger?.warn(
        `Failed to invoke Redis sync for "${provider}"`,
        { provider, key, error: err?.message || String(err) },
        'ResilienceService',
      );
    }
  }
}
