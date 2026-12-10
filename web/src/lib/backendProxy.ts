import { NextResponse } from 'next/server';

const BACKEND_BASE_URL = (
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://127.0.0.1:4000'
).replace(/\/+$/, '');

export async function proxyToBackend(
  request: Request,
  backendPath: string
): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();
  try {
    const url = new URL(request.url);
    const targetUrl = `${BACKEND_BASE_URL}${backendPath}${url.search}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-request-id': requestId,
    };

    const forwardHeaders = [
      'authorization',
      'x-tenant-id',
      'x-institution-id',
      'x-forwarded-for',
      'x-real-ip',
    ];
    for (const h of forwardHeaders) {
      const val = request.headers.get(h);
      if (val) headers[h] = val;
    }

    const init: RequestInit = {
      method: request.method,
      headers,
      cache: 'no-store',
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const bodyText = await request.text();
      if (bodyText) init.body = bodyText;
    }

    const rawTimeout = Number(process.env.BACKEND_PROXY_TIMEOUT_MS || 25000);
    const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : 25000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    let text: string;
    try {
      res = await fetch(targetUrl, { ...init, signal: controller.signal });
      text = await res.text();
    } finally {
      clearTimeout(timer);
    }

    let data: any;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { status: res.ok ? 'success' : 'error', message: text };
    }

    return NextResponse.json(data, {
      status: res.status,
      headers: { 'X-Request-Id': requestId },
    });
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      return NextResponse.json(
        {
          status: 'error',
          message: 'Backend request timed out',
          data: [],
        },
        { status: 504, headers: { 'X-Request-Id': requestId } }
      );
    }
    return NextResponse.json(
      {
        status: 'error',
        message: error?.message || 'Backend service unavailable',
        data: [],
      },
      { status: 502, headers: { 'X-Request-Id': requestId } }
    );
  }
}
