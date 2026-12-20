import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL =
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://127.0.0.1:4000';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ fileName: string }> },
) {
  const { fileName } = await context.params;
  const targetUrl = `${BACKEND_URL.replace(/\/+$/, '')}/api/live-classes/recordings/file/${encodeURIComponent(fileName)}`;
  const res = await fetch(targetUrl, { cache: 'no-store' });
  if (!res.ok) {
    return NextResponse.json({ message: 'Recording not found' }, { status: res.status });
  }
  const contentType = res.headers.get('content-type') || 'video/webm';
  return new NextResponse(res.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    },
  });
}
