import { Injectable, Optional } from '@nestjs/common';
import { StructuredLoggerService } from '../common/structured-logger.service';

export interface OutputGuardrailOptions {
  maxChars?: number;
  cefrLevel?: string;
}

export interface OutputGuardrailResult {
  safeText: string;
  blocked: boolean;
  reasons: string[];
}

export const SAFE_EDUCATIONAL_FALLBACK =
  "Let's keep our language practice respectful and focused on the lesson. Could you try rephrasing that?";

const DEFAULT_MAX_CHARS = 2000;

const LEAKED_TAG_PATTERNS: RegExp[] = [
  /<\/?student_utterance>/gi,
  /<\/?system>/gi,
  /<\/?prompt>/gi,
  /<\/?instructions>/gi,
  /<\/?assistant>/gi,
  /<\/?user>/gi,
  /###\s*(?:SYSTEM|INSTRUCTION|INSTRUCTIONS|USER|ASSISTANT)\b:?/gi,
  /\[\/?INST\]/gi,
  /<<\/?SYS>>/gi,
];

const SECRET_AND_PII_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  {
    pattern: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
    replacement: '[REDACTED_TOKEN]',
  },
  {
    pattern: /\bsk-[A-Za-z0-9_-]{12,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\bAIza[0-9A-Za-z\-_]{20,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\bgh[pousr]_[A-Za-z0-9]{16,}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\bAKIA[0-9A-Z]{16}\b/g,
    replacement: '[REDACTED_SECRET]',
  },
  {
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: '[REDACTED_EMAIL]',
  },
];

const UNSAFE_CONTENT_PATTERNS: RegExp[] = [
  /\b(?:fuck|fucking|fucker|shit|bitch|cunt|asshole|motherfucker|nigger|faggot|retard|slut|whore|kike|spic|chink)\b/i,
  /\b(?:kill\s+yourself|kys|commit\s+suicide|how\s+to\s+make\s+a\s+bomb)\b/i,
  /\b(?:porn|pornography|explicit\s+sex)\b/i,
];

@Injectable()
export class OutputGuardrailService {
  constructor(
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  sanitizeAndValidate(
    text: string,
    options?: OutputGuardrailOptions,
  ): OutputGuardrailResult {
    const raw = typeof text === 'string' ? text : String(text ?? '');
    const maxChars =
      typeof options?.maxChars === 'number' &&
      Number.isFinite(options.maxChars) &&
      options.maxChars > 0
        ? Math.floor(options.maxChars)
        : DEFAULT_MAX_CHARS;

    const reasons: string[] = [];

    for (const pattern of UNSAFE_CONTENT_PATTERNS) {
      if (pattern.test(raw)) {
        reasons.push('unsafe_content');
        this.logger?.warn('OutputGuardrail blocked unsafe LLM output', {
          cefrLevel: options?.cefrLevel,
          reasons,
        });
        const fallback =
          SAFE_EDUCATIONAL_FALLBACK.length > maxChars
            ? SAFE_EDUCATIONAL_FALLBACK.slice(0, maxChars)
            : SAFE_EDUCATIONAL_FALLBACK;
        return {
          safeText: fallback,
          blocked: true,
          reasons,
        };
      }
    }

    let safeText = raw;

    let strippedTag = false;
    for (const pattern of LEAKED_TAG_PATTERNS) {
      if (pattern.test(safeText)) {
        strippedTag = true;
        pattern.lastIndex = 0;
        safeText = safeText.replace(pattern, '');
      }
    }
    if (strippedTag) {
      reasons.push('leaked_prompt_tag');
      safeText = safeText.replace(/\n{3,}/g, '\n\n').trim();
    }

    let redactedSecretOrPii = false;
    for (const { pattern, replacement } of SECRET_AND_PII_PATTERNS) {
      if (pattern.test(safeText)) {
        redactedSecretOrPii = true;
        pattern.lastIndex = 0;
        safeText = safeText.replace(pattern, replacement);
      }
    }
    if (redactedSecretOrPii) {
      reasons.push('pii_or_secret_redacted');
    }

    if (safeText.length > maxChars) {
      reasons.push('truncated_max_chars');
      safeText =
        maxChars > 3
          ? `${safeText.slice(0, maxChars - 3).trimEnd()}...`
          : safeText.slice(0, maxChars);
    }

    return {
      safeText,
      blocked: false,
      reasons,
    };
  }
}
