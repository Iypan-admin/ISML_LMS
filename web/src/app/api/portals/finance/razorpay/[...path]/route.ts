import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = (
  process.env.BACKEND_URL ||
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://127.0.0.1:4000'
).replace(/\/+$/, '');

async function handleRazorpayProxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const requestId = request.headers.get('x-request-id') || crypto.randomUUID();

  try {
    const { path } = await context.params;
    if (
      !Array.isArray(path) ||
      path.length === 0 ||
      path.some((seg) => !seg || seg === '.' || seg === '..' || seg.includes('/'))
    ) {
      return NextResponse.json(
        { status: 'error', message: 'Invalid Razorpay endpoint path.' },
        { status: 400, headers: { 'X-Request-Id': requestId } },
      );
    }

    const subPath = path.map((seg) => encodeURIComponent(seg)).join('/');
    const search = request.nextUrl.search || '';
    const targetUrl = `${BACKEND_URL}/api/portals/finance/razorpay/${subPath}${search}`;

    const headers: Record<string, string> = {
      'x-request-id': requestId,
    };

    const cookieToken =
      request.cookies.get('isml_token')?.value ||
      request.cookies.get('token')?.value;
    const authHeader =
      request.headers.get('authorization') ||
      (cookieToken ? `Bearer ${cookieToken}` : null);
    if (authHeader) {
      headers['authorization'] = authHeader;
    }

    const forwardHeaders = [
      'x-razorpay-signature',
      'x-tenant-id',
      'x-institution-id',
      'x-forwarded-for',
      'x-real-ip',
      'cookie',
    ];
    for (const h of forwardHeaders) {
      const val = request.headers.get(h);
      if (val) {
        headers[h] = val;
      }
    }

    const init: RequestInit = {
      method: request.method,
      headers,
      cache: 'no-store',
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const incomingContentType = request.headers.get('content-type') || '';
      headers['content-type'] =
        incomingContentType && !incomingContentType.startsWith('text/plain')
          ? incomingContentType
          : 'application/json';

      const bodyText = await request.text();
      if (bodyText) {
        init.body = bodyText;
      }
    }

    const rawTimeout = Number(process.env.BACKEND_PROXY_TIMEOUT_MS || 25000);
    const timeoutMs =
      Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : 25000;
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

    let data: unknown;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { status: res.ok ? 'success' : 'error', message: text };
    }

    return NextResponse.json(data, {
      status: res.status,
      headers: {
        'X-Request-Id': requestId,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (error: unknown) {
    const err = error as { name?: string; message?: string };
    if (err?.name === 'AbortError') {
      return NextResponse.json(
        {
          status: 'error',
          message: 'Payment gateway proxy request timed out.',
        },
        { status: 504, headers: { 'X-Request-Id': requestId } },
      );
    }

    return NextResponse.json(
      {
        status: 'error',
        message: err?.message || 'Unable to reach payment backend service.',
      },
      { status: 502, headers: { 'X-Request-Id': requestId } },
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  return handleRazorpayProxy(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  return handleRazorpayProxy(request, context);
}
