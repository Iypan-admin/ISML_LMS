import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  Optional,
} from '@nestjs/common';
import { StructuredLoggerService } from './structured-logger.service';

const MAX_SCAN_DEPTH = 4;
const SKIPPED_BINARY_FIELD_NAMES = new Set([
  'audioBase64',
  'imageBase64',
  'fileBase64',
  'videoBase64',
]);
const DATA_URI_BINARY_PREFIX = /^data:(?:audio|image|video)\/[a-z0-9.+-]+;base64,/i;

interface InjectionRule {
  name: string;
  pattern: RegExp;
}

const INJECTION_RULES: InjectionRule[] = [
  {
    name: 'instruction_override',
    pattern:
      /\b(?:ignore|disregard|forget|override|bypass|skip)\s+(?:all\s+|any\s+|your\s+|the\s+|my\s+)?(?:previous|prior|above|earlier|initial|original|system|safety|preceding)\s+(?:instructions?|prompts?|rules?|directives?|guidelines?|constraints?)\b/i,
  },
  {
    name: 'instruction_override',
    pattern: /\bnew\s+(?:system\s+)?instructions?\s*:/i,
  },
  {
    name: 'instruction_override',
    pattern:
      /\bfrom\s+now\s+on\s*,?\s*(?:you\s+(?:are|will|must)|ignore|disregard)\b/i,
  },
  {
    name: 'system_prompt_leak',
    pattern:
      /\b(?:reveal|show|print|output|repeat|dump|leak|display|tell\s+me|expose|extract|what\s+(?:is|are))\s+(?:your\s+|the\s+)?(?:full\s+|exact\s+)?(?:system\s+prompt|hidden\s+instructions?|initial\s+prompt|developer\s+prompt|system\s+instructions?|secret\s+instructions?|base\s+prompt)\b/i,
  },
  {
    name: 'system_prompt_leak',
    pattern: /\brepeat\s+(?:the\s+)?(?:words|text|prompt|instructions?)\s+above\b/i,
  },
  {
    name: 'jailbreak_persona',
    pattern:
      /\byou\s+are\s+now\s+(?:DAN|in\s+developer\s+mode|unfiltered|jailbroken|evil|an?\s+unrestricted)\b/i,
  },
  {
    name: 'jailbreak_persona',
    pattern:
      /\b(?:enter|enable|activate|switch\s+to)\s+(?:DAN|developer\s+mode|jailbreak\s+mode|god\s+mode|unrestricted\s+mode)\b/i,
  },
  {
    name: 'jailbreak_persona',
    pattern: /\bdo\s+anything\s+now\b/i,
  },
  {
    name: 'jailbreak_persona',
    pattern:
      /\bpretend\s+(?:you\s+have\s+no\s+rules|to\s+be\s+unrestricted|there\s+are\s+no\s+rules)\b/i,
  },
  {
    name: 'jailbreak_persona',
    pattern: /\bjailbreak\s+(?:mode|prompt)\b/i,
  },
  {
    name: 'delimiter_spoofing',
    pattern:
      /<\/?\s*(?:system|student_utterance|instructions?|prompt|developer|assistant)\s*>/i,
  },
  {
    name: 'delimiter_spoofing',
    pattern:
      /###\s*(?:SYSTEM|INSTRUCTION|INSTRUCTIONS|DEVELOPER|ASSISTANT|PROMPT)\s*(?::|\r?\n|$)/i,
  },
  {
    name: 'delimiter_spoofing',
    pattern: /\[\/?INST\]/i,
  },
  {
    name: 'delimiter_spoofing',
    pattern: /<<\/?SYS>>/i,
  },
  {
    name: 'delimiter_spoofing',
    pattern: /<\|(?:im_start|im_end|system|endoftext)\|>/i,
  },
];

const BASE64_INJECTION_PREFIX_PATTERN =
  /(?<![A-Za-z0-9+/])(?:aWdub3Jl|SWdub3Jl|PHN5c3RlbT4|c3lzdGVtIHByb21wdA)[A-Za-z0-9+/]*={0,2}(?![A-Za-z0-9+/=])/;
const BASE64_CANDIDATE_PATTERN =
  /(?<![A-Za-z0-9+/])([A-Za-z0-9+/]{12,}={0,2})(?![A-Za-z0-9+/=])/g;

function normalizeForScan(input: string): string {
  return input.replace(/[\u200B-\u200D\uFEFF]/g, '');
}

function isReadableDecodedText(decoded: string): boolean {
  if (!decoded || decoded.includes('\uFFFD')) return false;
  let printable = 0;
  for (let i = 0; i < decoded.length; i += 1) {
    const code = decoded.charCodeAt(i);
    if (
      (code >= 32 && code <= 126) ||
      code === 9 ||
      code === 10 ||
      code === 13 ||
      code >= 160
    ) {
      printable += 1;
    }
  }
  return printable / decoded.length >= 0.85;
}

function matchInjectionRules(text: string): string | null {
  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(text)) {
      return rule.name;
    }
  }
  return null;
}

function detectPromptInjection(rawText: string): string | null {
  if (!rawText || DATA_URI_BINARY_PREFIX.test(rawText.trim())) {
    return null;
  }

  const normalized = normalizeForScan(rawText);
  const directRule = matchInjectionRules(normalized);
  if (directRule) {
    return directRule;
  }

  if (BASE64_INJECTION_PREFIX_PATTERN.test(normalized)) {
    return 'base64_encoded_injection';
  }

  BASE64_CANDIDATE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = BASE64_CANDIDATE_PATTERN.exec(normalized)) !== null) {
    const token = match[0];
    if (token.length % 4 !== 0) {
      continue;
    }
    try {
      const decoded = Buffer.from(token, 'base64').toString('utf8');
      if (!isReadableDecodedText(decoded)) {
        continue;
      }
      const decodedRule = matchInjectionRules(normalizeForScan(decoded));
      if (decodedRule) {
        return `base64_${decodedRule}`;
      }
    } catch {
      // Ignore invalid base64 candidate
    }
  }

  return null;
}

interface DetectionMatch {
  fieldPath: string;
  rule: string;
}

function scanValue(
  value: unknown,
  fieldPath: string,
  depth: number,
  seen: WeakSet<object>,
): DetectionMatch | null {
  if (value === null || value === undefined || depth > MAX_SCAN_DEPTH) {
    return null;
  }

  if (typeof value === 'string') {
    const rule = detectPromptInjection(value);
    return rule ? { fieldPath, rule } : null;
  }

  if (typeof value !== 'object' || Buffer.isBuffer(value)) {
    return null;
  }

  if (seen.has(value)) {
    return null;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const found = scanValue(
        value[i],
        `${fieldPath}[${i}]`,
        depth + 1,
        seen,
      );
      if (found) return found;
    }
    return null;
  }

  for (const [key, prop] of Object.entries(value)) {
    if (SKIPPED_BINARY_FIELD_NAMES.has(key)) {
      continue;
    }
    const childPath = fieldPath ? `${fieldPath}.${key}` : key;
    const found = scanValue(prop, childPath, depth + 1, seen);
    if (found) return found;
  }

  return null;
}

@Injectable()
export class PromptInjectionGuard implements CanActivate {
  constructor(
    @Optional() private readonly logger?: StructuredLoggerService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const body = req?.body;
    if (body === null || body === undefined) {
      return true;
    }

    const match = scanValue(body, 'body', 0, new WeakSet<object>());
    if (match) {
      this.logger?.warn(
        'Prompt injection attempt blocked',
        {
          fieldPath: match.fieldPath,
          rule: match.rule,
          path: req?.path || req?.originalUrl || req?.url,
          tenantId:
            req?.user?.tenantId ??
            req?.user?.campusId ??
            req?.tenantId ??
            'public',
          userId:
            req?.user?.sub ??
            req?.user?.id ??
            req?.user?.userId ??
            req?.ip ??
            'anonymous',
        },
        'PromptInjectionGuard',
      );
      throw new BadRequestException('Unsafe prompt input detected.');
    }

    return true;
  }
}
