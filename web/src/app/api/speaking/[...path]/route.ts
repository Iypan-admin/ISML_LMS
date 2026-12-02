import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:4000';

async function handleProxy(request: NextRequest) {
  try {
    const pathname = request.nextUrl.pathname;
    const subPath = pathname.replace(/^\/api\/speaking\/?/, '');
    const search = request.nextUrl.search || '';
    const targetUrl = `${BACKEND_URL.replace(/\/$/, '')}/api/speaking/${subPath}${search}`;

    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    request.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower !== 'host' && lower !== 'content-length') {
        headers[lower] = value;
      }
    });

    let body: string | undefined = undefined;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      try {
        body = await request.text();
      } catch { }
    }

    const res = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: body && body.trim().length > 0 ? body : undefined,
      cache: 'no-store',
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    }

    const text = await res.text();
    return new NextResponse(text, {
      status: res.status,
      headers: { 'Content-Type': contentType },
    });
  } catch (error: any) {
    console.error('Speaking API Proxy Error:', error?.message);
    return NextResponse.json(
      {
        status: 'error',
        message: 'Unable to reach Speaking Engine backend. Ensure backend is running on port 4000.',
        error: error?.message,
      },
      { status: 502 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleProxy(request);
}

export async function POST(request: NextRequest) {
  return handleProxy(request);
}

export async function PUT(request: NextRequest) {
  return handleProxy(request);
}

export async function DELETE(request: NextRequest) {
  return handleProxy(request);
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
