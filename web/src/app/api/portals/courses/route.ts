import { NextResponse } from 'next/server';
import { proxyToBackend } from '@/lib/backendProxy';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const includeDrafts = searchParams.get('includeDrafts') === 'true';

  const res = await proxyToBackend(request, '/api/portals/courses');
  if (includeDrafts || !res.ok) return res;

  try {
    const json = await res.json();
    if (json?.status === 'success' && Array.isArray(json.data)) {
      const published = json.data.filter((c: any) => !c.status || c.status === 'PUBLISHED');
      return NextResponse.json({
        ...json,
        total: published.length,
        data: published,
      });
    }
    return NextResponse.json(json);
  } catch {
    return res;
  }
}

export async function POST(request: Request) {
  return proxyToBackend(request, '/api/portals/courses');
}

export async function PATCH(request: Request) {
  return proxyToBackend(request, '/api/portals/courses');
}

export async function DELETE(request: Request) {
  return proxyToBackend(request, '/api/portals/courses');
}
