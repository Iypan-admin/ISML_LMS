import { NextResponse } from 'next/server';

const BACKEND_BASE_URL = (
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://127.0.0.1:4000'
).replace(/\/+$/, '');

export async function POST(request: Request) {
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();
  try {
    const url = new URL(request.url);
    const targetUrl = `${BACKEND_BASE_URL}/api/portals/tts-listening-from-file${url.search}`;

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { status: 'error', message: 'Invalid multipart form data' },
        { status: 400, headers: { 'X-Request-Id': requestId } }
      );
    }

    const headers: Record<string, string> = {
      'x-request-id': requestId,
    };

    const forwardHeaders = [
      'authorization',
      'cookie',
      'x-tenant-id',
      'x-institution-id',
      'x-forwarded-for',
      'x-real-ip',
    ];
    for (const h of forwardHeaders) {
      const val = request.headers.get(h);
      if (val) headers[h] = val;
    }

    const rawTimeout = Number(process.env.BACKEND_PROXY_TIMEOUT_MS || 120000);
    const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : 120000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    let text: string;
    try {
      // Omit Content-Type so fetch generates multipart/form-data with the matching boundary.
      res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: formData,
        cache: 'no-store',
        signal: controller.signal,
      });
      text = await res.text();
    } finally {
      clearTimeout(timer);
    }

    let data: unknown;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { status: res.ok ? 'success' : 'error', message: text };
    }

    return NextResponse.json(data, {
      status: res.status,
      headers: { 'X-Request-Id': requestId },
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') {
      return NextResponse.json(
        {
          status: 'error',
          message: 'Backend request timed out',
          data: [],
        },
        { status: 504, headers: { 'X-Request-Id': requestId } }
      );
    }
    const message = error instanceof Error ? error.message : 'Backend service unavailable';
    return NextResponse.json(
      {
        status: 'error',
        message,
        data: [],
      },
      { status: 502, headers: { 'X-Request-Id': requestId } }
    );
  }
}
