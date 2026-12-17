import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL =
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://127.0.0.1:4000';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const cookieToken =
      req.cookies.get('isml_token')?.value || req.cookies.get('token')?.value;
    const authHeader =
      req.headers.get('authorization') ||
      (cookieToken ? `Bearer ${cookieToken}` : null);
    const cookieHeader = req.headers.get('cookie');

    const res = await fetch(`${BACKEND_URL}/api/portals/retail-profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authHeader ? { Authorization: authHeader } : {}),
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
      body: JSON.stringify(body),
    });

    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch (err: any) {
    return NextResponse.json(
      { message: err?.message || 'Failed to save profile' },
      { status: 500 }
    );
  }
}
