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
  try {
    const url = new URL(request.url);
    const targetUrl = `${BACKEND_BASE_URL}${backendPath}${url.search}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    const forwardHeaders = ['authorization', 'x-tenant-id', 'x-institution-id'];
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

    const res = await fetch(targetUrl, init);
    const text = await res.text();

    let data: any;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { status: res.ok ? 'success' : 'error', message: text };
    }

    return NextResponse.json(data, { status: res.status });
  } catch (error: any) {
    return NextResponse.json(
      {
        status: 'error',
        message: error?.message || 'Backend service unavailable',
        data: [],
      },
      { status: 502 }
    );
  }
}
