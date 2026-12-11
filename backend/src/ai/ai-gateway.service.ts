import { Injectable, Optional } from '@nestjs/common';
import { BackendCacheService } from '../cache/backend-cache.service';
import {
  ResilienceExecuteOptions,
  ResilienceService,
  UpstreamHttpError,
  fetchWithTimeout,
} from '../common/resilience.service';
import { StructuredLoggerService } from '../common/structured-logger.service';
import { AiFinOpsService } from './ai-finops.service';
import { OutputGuardrailService } from './output-guardrail.service';
import { TenantAiPolicyService } from './tenant-ai-policy.service';

export type AiModelTier = 'fast' | 'balanced' | 'pro';

export interface AiGatewayContext {
  tenantId?: string;
  userId?: string;
}

export interface AiTextGenerationOptions extends AiGatewayContext {
  model?: string;
  tier?: AiModelTier;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface TranscribeResult {
  transcript: string;
  provider: 'cache' | 'deepgram' | 'openai' | 'gemini' | 'none';
  cacheHit: boolean;
  failoverUsed: boolean;
}

export interface GenerateTextResult {
  text: string;
  provider: 'gemini' | 'openai' | 'none';
  model: string;
  cacheHit: boolean;
  failoverUsed: boolean;
  inputTokens: number;
  outputTokens: number;
}

const DEEPGRAM_STT_URL =
  'https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&detect_language=true';
const OPENAI_WHISPER_URL = 'https://api.openai.com/v1/audio/transcriptions';
const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_OPENAI_LLM_MODEL = 'gpt-4o-mini';

const GATEWAY_RESILIENCE_OPTIONS: ResilienceExecuteOptions = {
  timeoutMs: 8_000,
  maxRetries: 1,
  failureThreshold: 5,
  cooldownMs: 30_000,
  maxConcurrent: 15,
};

function resolveGeminiModelChain(options?: AiTextGenerationOptions): string[] {
  const tier = options?.tier ?? 'balanced';
  let baseModels: string[];
  if (tier === 'fast') {
    baseModels = ['gemini-2.0-flash-lite', 'gemini-2.0-flash', 'gemini-2.5-flash'];
  } else if (tier === 'pro') {
    baseModels = ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.0-flash'];
  } else {
    const envModel = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    baseModels = [envModel, 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];
  }

  const explicitModel = options?.model?.trim();
  const combined = explicitModel ? [explicitModel, ...baseModels] : baseModels;

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const model of combined) {
    const trimmed = model.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      deduped.push(trimmed);
    }
  }
  return deduped;
}

function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

function mimeTypeToExtension(mimeType: string): string {
  const clean = mimeType.split(';')[0].trim().toLowerCase();
  if (clean.includes('mp3') || clean.includes('mpeg')) return 'mp3';
  if (clean.includes('wav')) return 'wav';
  if (clean.includes('ogg')) return 'ogg';
  if (clean.includes('mp4') || clean.includes('m4a')) return 'm4a';
  if (clean.includes('flac')) return 'flac';
  return 'webm';
}

function inferMimeTypeFromUrl(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('.mp3')) return 'audio/mpeg';
  if (lower.includes('.wav')) return 'audio/wav';
  if (lower.includes('.ogg')) return 'audio/ogg';
  if (lower.includes('.m4a') || lower.includes('.mp4')) return 'audio/mp4';
  if (lower.includes('.flac')) return 'audio/flac';
  return 'audio/webm';
}

@Injectable()
export class AiGatewayService {
  constructor(
    @Optional() private readonly resilience?: ResilienceService,
    @Optional() private readonly finOps?: AiFinOpsService,
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly outputGuardrail?: OutputGuardrailService,
    @Optional() private readonly tenantPolicy?: TenantAiPolicyService,
  ) {}

  async transcribeUrl(
    url: string,
    context?: AiGatewayContext,
  ): Promise<TranscribeResult> {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) {
      return {
        transcript: '',
        provider: 'none',
        cacheHit: false,
        failoverUsed: false,
      };
    }

    const cacheKey = BackendCacheService.hashKey('stt:ref', cleanUrl);
    const cacheStartedAt = Date.now();
    try {
      const cached = await BackendCacheService.getDistributed<string>(
        cacheKey,
        300_000,
      );
      if (cached?.value && cached.value.trim()) {
        const transcript = cached.value.trim();
        this.finOps?.recordUsage({
          provider: 'cache',
          model: cached.tier,
          operation: 'stt',
          tenantId: context?.tenantId,
          userId: context?.userId,
          latencyMs: Date.now() - cacheStartedAt,
          cacheHit: true,
          failoverUsed: false,
          status: 'success',
        });
        return {
          transcript,
          provider: 'cache',
          cacheHit: true,
          failoverUsed: false,
        };
      }
    } catch {
      // Fall through to live STT providers if cache lookup fails
    }

    let failedProviders = 0;
    const deepgramKey = process.env.DEEPGRAM_API_KEY?.trim();

    if (deepgramKey) {
      const startedAt = Date.now();
      try {
        const res = await this.executeProviderFetch(
          'deepgram',
          DEEPGRAM_STT_URL,
          {
            method: 'POST',
            headers: {
              Authorization: `Token ${deepgramKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ url: cleanUrl }),
          },
        );
        const json: any = await res.json();
        const transcript =
          json?.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ||
          '';
        const durationSeconds =
          typeof json?.metadata?.duration === 'number'
            ? json.metadata.duration
            : undefined;

        this.finOps?.recordUsage({
          provider: 'deepgram',
          model: 'nova-2',
          operation: 'stt',
          tenantId: context?.tenantId,
          userId: context?.userId,
          durationSeconds,
          latencyMs: Date.now() - startedAt,
          cacheHit: false,
          failoverUsed: false,
          status: 'success',
        });

        if (transcript) {
          await BackendCacheService.setDistributed(
            cacheKey,
            transcript,
            86_400,
          ).catch(() => {});
        }

        return {
          transcript,
          provider: 'deepgram',
          cacheHit: false,
          failoverUsed: false,
        };
      } catch (err: any) {
        failedProviders += 1;
        this.recordFailureUsage(
          'deepgram',
          'nova-2',
          'stt',
          Date.now() - startedAt,
          false,
          context,
          err,
        );
      }
    }

    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!openaiKey && !geminiKey) {
      return {
        transcript: '',
        provider: 'none',
        cacheHit: false,
        failoverUsed: false,
      };
    }

    try {
      const audioRes = await this.executeProviderFetch(
        'audio-source',
        cleanUrl,
        { method: 'GET' },
      );
      const buffer = Buffer.from(await audioRes.arrayBuffer());
      const contentType =
        audioRes.headers?.get?.('content-type')?.split(';')[0]?.trim() ||
        inferMimeTypeFromUrl(cleanUrl);

      const fallbackResult = await this.transcribeWithFallbackChain(
        buffer,
        contentType,
        context,
        failedProviders,
        false,
      );

      if (fallbackResult.transcript) {
        await BackendCacheService.setDistributed(
          cacheKey,
          fallbackResult.transcript,
          86_400,
        ).catch(() => {});
      }

      return fallbackResult;
    } catch (err: any) {
      this.logger?.warn(
        'Failed to download reference audio URL for STT fallback',
        { error: err?.message || String(err), url: cleanUrl },
        'AiGatewayService',
      );
      return {
        transcript: '',
        provider: 'none',
        cacheHit: false,
        failoverUsed: false,
      };
    }
  }

  async transcribeBuffer(
    buffer: Buffer,
    mimeType: string,
    context?: AiGatewayContext,
  ): Promise<TranscribeResult> {
    if (!buffer || buffer.length === 0) {
      return {
        transcript: '',
        provider: 'none',
        cacheHit: false,
        failoverUsed: false,
      };
    }

    return this.transcribeWithFallbackChain(
      buffer,
      mimeType || 'audio/webm',
      context,
      0,
      true,
    );
  }

  async generateText(
    prompt: string,
    systemInstruction?: string,
    context?: AiTextGenerationOptions,
  ): Promise<GenerateTextResult> {
    const tenantId = context?.tenantId || 'public';
    const effectiveTier =
      (await this.tenantPolicy?.resolveAllowedTier(tenantId, context?.tier)) ??
      context?.tier;
    const effectiveContext: AiTextGenerationOptions | undefined =
      effectiveTier !== undefined
        ? { ...context, tier: effectiveTier }
        : context;

    let failedProviders = 0;
    const geminiKey = process.env.GEMINI_API_KEY?.trim();

    if (geminiKey) {
      const geminiModels = resolveGeminiModelChain(effectiveContext);
      const body: Record<string, any> = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      };
      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
      }
      if (
        context?.temperature !== undefined ||
        context?.maxOutputTokens !== undefined
      ) {
        body.generationConfig = {
          ...(context.temperature !== undefined
            ? { temperature: context.temperature }
            : {}),
          ...(context.maxOutputTokens !== undefined
            ? { maxOutputTokens: context.maxOutputTokens }
            : {}),
        };
      }
      const serializedBody = JSON.stringify(body);

      for (const geminiModel of geminiModels) {
        const startedAt = Date.now();
        const failoverUsed = failedProviders > 0;
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
          const res = await this.executeProviderFetch(
            `gemini:${geminiModel}`,
            url,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: serializedBody,
            },
          );
          const json: any = await res.json();
          const rawText =
            json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
          const inputTokens =
            typeof json?.usageMetadata?.promptTokenCount === 'number'
              ? json.usageMetadata.promptTokenCount
              : estimateTokens(`${systemInstruction || ''}\n${prompt}`);
          const outputTokens =
            typeof json?.usageMetadata?.candidatesTokenCount === 'number'
              ? json.usageMetadata.candidatesTokenCount
              : estimateTokens(rawText);
          const text = this.outputGuardrail
            ? this.outputGuardrail.sanitizeAndValidate(rawText).safeText
            : rawText;

          this.finOps?.recordUsage({
            provider: 'gemini',
            model: geminiModel,
            operation: 'llm',
            tenantId: context?.tenantId,
            userId: context?.userId,
            inputTokens,
            outputTokens,
            latencyMs: Date.now() - startedAt,
            cacheHit: false,
            failoverUsed,
            status: 'success',
          });

          return {
            text,
            provider: 'gemini',
            model: geminiModel,
            cacheHit: false,
            failoverUsed,
            inputTokens,
            outputTokens,
          };
        } catch (err: any) {
          failedProviders += 1;
          this.recordFailureUsage(
            'gemini',
            geminiModel,
            'llm',
            Date.now() - startedAt,
            failoverUsed,
            context,
            err,
          );
        }
      }
    }

    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    if (openaiKey) {
      const startedAt = Date.now();
      const failoverUsed = failedProviders > 0;
      try {
        const messages: Array<{ role: string; content: string }> = [];
        if (systemInstruction) {
          messages.push({ role: 'system', content: systemInstruction });
        }
        messages.push({ role: 'user', content: prompt });

        const body: Record<string, any> = {
          model: DEFAULT_OPENAI_LLM_MODEL,
          messages,
        };
        if (context?.temperature !== undefined) {
          body.temperature = context.temperature;
        }
        if (context?.maxOutputTokens !== undefined) {
          body.max_tokens = context.maxOutputTokens;
        }

        const res = await this.executeProviderFetch('openai', OPENAI_CHAT_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${openaiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });
        const json: any = await res.json();
        const rawText = json?.choices?.[0]?.message?.content?.trim() || '';
        const inputTokens =
          typeof json?.usage?.prompt_tokens === 'number'
            ? json.usage.prompt_tokens
            : estimateTokens(`${systemInstruction || ''}\n${prompt}`);
        const outputTokens =
          typeof json?.usage?.completion_tokens === 'number'
            ? json.usage.completion_tokens
            : estimateTokens(rawText);
        const text = this.outputGuardrail
          ? this.outputGuardrail.sanitizeAndValidate(rawText).safeText
          : rawText;

        this.finOps?.recordUsage({
          provider: 'openai',
          model: DEFAULT_OPENAI_LLM_MODEL,
          operation: 'llm',
          tenantId: context?.tenantId,
          userId: context?.userId,
          inputTokens,
          outputTokens,
          latencyMs: Date.now() - startedAt,
          cacheHit: false,
          failoverUsed,
          status: 'success',
        });

        return {
          text,
          provider: 'openai',
          model: DEFAULT_OPENAI_LLM_MODEL,
          cacheHit: false,
          failoverUsed,
          inputTokens,
          outputTokens,
        };
      } catch (err: any) {
        this.recordFailureUsage(
          'openai',
          DEFAULT_OPENAI_LLM_MODEL,
          'llm',
          Date.now() - startedAt,
          failoverUsed,
          context,
          err,
        );
      }
    }

    return {
      text: '',
      provider: 'none',
      model: 'none',
      cacheHit: false,
      failoverUsed: false,
      inputTokens: 0,
      outputTokens: 0,
    };
  }

  private async transcribeWithFallbackChain(
    buffer: Buffer,
    mimeType: string,
    context: AiGatewayContext | undefined,
    initialFailedProviders: number,
    includeDeepgram: boolean,
  ): Promise<TranscribeResult> {
    let failedProviders = initialFailedProviders;
    const normalizedMime = (mimeType || 'audio/webm').split(';')[0].trim();

    if (includeDeepgram) {
      const deepgramKey = process.env.DEEPGRAM_API_KEY?.trim();
      if (deepgramKey) {
        const startedAt = Date.now();
        try {
          const res = await this.executeProviderFetch(
            'deepgram',
            DEEPGRAM_STT_URL,
            {
              method: 'POST',
              headers: {
                Authorization: `Token ${deepgramKey}`,
                'Content-Type': normalizedMime,
              },
              body: new Uint8Array(buffer),
            },
          );
          const json: any = await res.json();
          const transcript =
            json?.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ||
            '';
          const durationSeconds =
            typeof json?.metadata?.duration === 'number'
              ? json.metadata.duration
              : undefined;

          this.finOps?.recordUsage({
            provider: 'deepgram',
            model: 'nova-2',
            operation: 'stt',
            tenantId: context?.tenantId,
            userId: context?.userId,
            durationSeconds,
            latencyMs: Date.now() - startedAt,
            cacheHit: false,
            failoverUsed: false,
            status: 'success',
          });

          return {
            transcript,
            provider: 'deepgram',
            cacheHit: false,
            failoverUsed: false,
          };
        } catch (err: any) {
          failedProviders += 1;
          this.recordFailureUsage(
            'deepgram',
            'nova-2',
            'stt',
            Date.now() - startedAt,
            false,
            context,
            err,
          );
        }
      }
    }

    const openaiKey = process.env.OPENAI_API_KEY?.trim();
    if (openaiKey) {
      const startedAt = Date.now();
      const failoverUsed = failedProviders > 0;
      try {
        const form = new FormData();
        const ext = mimeTypeToExtension(normalizedMime);
        form.append(
          'file',
          new Blob([new Uint8Array(buffer)], { type: normalizedMime }),
          `audio.${ext}`,
        );
        form.append('model', 'whisper-1');

        const res = await this.executeProviderFetch(
          'openai',
          OPENAI_WHISPER_URL,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${openaiKey}`,
            },
            body: form,
          },
        );
        const json: any = await res.json();
        const transcript = json?.text?.trim() || '';
        const durationSeconds =
          typeof json?.duration === 'number' ? json.duration : undefined;

        this.finOps?.recordUsage({
          provider: 'openai',
          model: 'whisper-1',
          operation: 'stt',
          tenantId: context?.tenantId,
          userId: context?.userId,
          durationSeconds,
          latencyMs: Date.now() - startedAt,
          cacheHit: false,
          failoverUsed,
          status: 'success',
        });

        return {
          transcript,
          provider: 'openai',
          cacheHit: false,
          failoverUsed,
        };
      } catch (err: any) {
        failedProviders += 1;
        this.recordFailureUsage(
          'openai',
          'whisper-1',
          'stt',
          Date.now() - startedAt,
          failoverUsed,
          context,
          err,
        );
      }
    }

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (geminiKey) {
      const startedAt = Date.now();
      const failoverUsed = failedProviders > 0;
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent?key=${encodeURIComponent(geminiKey)}`;
        const res = await this.executeProviderFetch('gemini', url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: 'Transcribe the spoken audio accurately. Return ONLY the verbatim transcript text with no markdown or commentary.',
                  },
                  {
                    inlineData: {
                      mimeType: normalizedMime,
                      data: buffer.toString('base64'),
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
            },
          }),
        });
        const json: any = await res.json();
        const transcript =
          json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
        const inputTokens =
          typeof json?.usageMetadata?.promptTokenCount === 'number'
            ? json.usageMetadata.promptTokenCount
            : 0;
        const outputTokens =
          typeof json?.usageMetadata?.candidatesTokenCount === 'number'
            ? json.usageMetadata.candidatesTokenCount
            : estimateTokens(transcript);

        this.finOps?.recordUsage({
          provider: 'gemini',
          model: DEFAULT_GEMINI_MODEL,
          operation: 'stt',
          tenantId: context?.tenantId,
          userId: context?.userId,
          inputTokens,
          outputTokens,
          latencyMs: Date.now() - startedAt,
          cacheHit: false,
          failoverUsed,
          status: 'success',
        });

        return {
          transcript,
          provider: 'gemini',
          cacheHit: false,
          failoverUsed,
        };
      } catch (err: any) {
        this.recordFailureUsage(
          'gemini',
          DEFAULT_GEMINI_MODEL,
          'stt',
          Date.now() - startedAt,
          failoverUsed,
          context,
          err,
        );
      }
    }

    return {
      transcript: '',
      provider: 'none',
      cacheHit: false,
      failoverUsed: false,
    };
  }

  private async executeProviderFetch(
    provider: string,
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    const res = this.resilience
      ? await this.resilience.executeFetch(
          provider,
          url,
          init,
          GATEWAY_RESILIENCE_OPTIONS,
        )
      : await fetchWithTimeout(
          url,
          init,
          GATEWAY_RESILIENCE_OPTIONS.timeoutMs,
        );

    if (!res.ok) {
      throw new UpstreamHttpError(
        provider,
        res.status,
        `Upstream "${provider}" responded with HTTP ${res.status}`,
        res,
      );
    }

    return res;
  }

  private recordFailureUsage(
    provider: string,
    model: string,
    operation: 'stt' | 'llm',
    latencyMs: number,
    failoverUsed: boolean,
    context: AiGatewayContext | undefined,
    err: any,
  ): void {
    this.finOps?.recordUsage({
      provider,
      model,
      operation,
      tenantId: context?.tenantId,
      userId: context?.userId,
      latencyMs,
      cacheHit: false,
      failoverUsed,
      status: 'error',
    });
    this.logger?.warn(
      `AI provider "${provider}" failed for ${operation}`,
      {
        provider,
        model,
        operation,
        error: err?.message || String(err),
        name: err?.name,
      },
      'AiGatewayService',
    );
  }
}
