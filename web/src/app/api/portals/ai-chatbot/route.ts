import { NextRequest, NextResponse } from 'next/server';

const SPEAKING_AGENT_BASE_URL = (
  process.env.SPEAKING_AGENT_URL ||
  process.env.NEXT_PUBLIC_SPEAKING_AGENT_URL ||
  'http://127.0.0.1:8000'
).replace(/\/+$/, '');

const DEFAULT_TIMEOUT_MS = 25000;

interface ChatHistoryItem {
  role: string;
  content: string;
}

function getTimeoutMs(): number {
  const raw = Number(process.env.AI_CHATBOT_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TIMEOUT_MS;
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { status: 'error', message: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { status: 'error', message: 'Request body must be a JSON object.' },
      { status: 400 }
    );
  }

  const payload = body as Record<string, unknown>;
  const message = typeof payload.message === 'string' ? payload.message.trim() : '';
  const language = typeof payload.language === 'string' ? payload.language.trim() : '';
  const level = typeof payload.level === 'string' ? payload.level.trim() : '';

  if (!message) {
    return NextResponse.json(
      { status: 'error', message: 'Field "message" must be a non-empty string.' },
      { status: 400 }
    );
  }

  if (!language) {
    return NextResponse.json(
      { status: 'error', message: 'Field "language" must be a non-empty string.' },
      { status: 400 }
    );
  }

  if (!level) {
    return NextResponse.json(
      { status: 'error', message: 'Field "level" must be a non-empty string.' },
      { status: 400 }
    );
  }

  let history: ChatHistoryItem[] = [];
  if (payload.history !== undefined) {
    if (!Array.isArray(payload.history)) {
      return NextResponse.json(
        { status: 'error', message: 'Field "history" must be an array when provided.' },
        { status: 400 }
      );
    }

    for (const item of payload.history) {
      if (
        !item ||
        typeof item !== 'object' ||
        typeof (item as Record<string, unknown>).role !== 'string' ||
        typeof (item as Record<string, unknown>).content !== 'string'
      ) {
        return NextResponse.json(
          {
            status: 'error',
            message: 'Each item in "history" must have string "role" and "content" fields.',
          },
          { status: 400 }
        );
      }
      history.push({
        role: (item as Record<string, string>).role.trim(),
        content: (item as Record<string, string>).content,
      });
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const authHeader = request.headers.get('authorization');
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), getTimeoutMs());

  try {
    const normalizedLevel = level.includes('/') ? level.split('/')[0].trim() : level;
    const targetUrl = `${SPEAKING_AGENT_BASE_URL}/api/ai-chatbot/ask`;
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: message,
        message,
        language,
        level,
        cefr_level: normalizedLevel,
        history,
      }),
      cache: 'no-store',
      signal: controller.signal,
    });

    const rawText = await res.text();
    let parsed: Record<string, unknown> = {};
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = { message: rawText };
      }
    }

    if (!res.ok) {
      const errMsg =
        (typeof parsed.detail === 'string' && parsed.detail) ||
        (typeof parsed.message === 'string' && parsed.message) ||
        'The AI Language Tutor could not process your request. Please try again.';
      return NextResponse.json(
        { status: 'error', message: errMsg },
        { status: res.status }
      );
    }

    const dataObj =
      parsed.data && typeof parsed.data === 'object'
        ? (parsed.data as Record<string, unknown>)
        : parsed;

    return NextResponse.json({
      status: 'success',
      data: {
        reply:
          typeof dataObj.reply === 'string'
            ? dataObj.reply
            : typeof dataObj.answer === 'string'
              ? dataObj.answer
              : '',
        language: typeof dataObj.language === 'string' ? dataObj.language : language,
        intent:
          typeof dataObj.intent === 'string'
            ? dataObj.intent
            : typeof (dataObj.chunk as Record<string, unknown> | undefined)?.intent === 'string'
              ? String((dataObj.chunk as Record<string, unknown>).intent)
              : 'general',
        guardrailTriggered: Boolean(
          dataObj.guardrailTriggered ?? dataObj.guardrail_triggered ?? dataObj.blocked ?? false
        ),
        chunks: dataObj.chunks ?? dataObj.chunk ?? null,
        model: typeof dataObj.model === 'string' ? dataObj.model : null,
      },
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') {
      return NextResponse.json(
        {
          status: 'error',
          message:
            'The AI Language Tutor took too long to respond. Please try again in a moment.',
        },
        { status: 504 }
      );
    }

    return NextResponse.json(
      {
        status: 'error',
        message:
          'The 24/7 AI Language Tutor service is currently offline. Please try again shortly or use 1-on-1 Tutor Support (9:00 AM – 5:00 PM).',
      },
      { status: 503 }
    );
  } finally {
    clearTimeout(timer);
  }
}
