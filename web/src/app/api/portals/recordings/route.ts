import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';

export async function GET(req: NextRequest) {
  try {
    const cookieHeader = req.headers.get('cookie') || '';
    const cookieToken = req.cookies.get('isml_token')?.value || req.cookies.get('token')?.value || '';
    const authHeader = req.headers.get('authorization') || (cookieToken ? `Bearer ${cookieToken}` : '');
    const res = await fetch(`${BACKEND_URL}/api/portals/recordings`, {
      method: 'GET',
      headers: {
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        ...(authHeader ? { authorization: authHeader } : {}),
      },
      cache: 'no-store',
    });
    const text = await res.text();
    return new NextResponse(text, {
      status: res.status,
      headers: { 'content-type': res.headers.get('content-type') || 'application/json' },
    });
  } catch (err: any) {
    return NextResponse.json({ status: 'error', message: err?.message || 'Proxy error' }, { status: 502 });
  }
}
