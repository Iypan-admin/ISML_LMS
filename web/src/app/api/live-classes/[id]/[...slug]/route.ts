import { proxyToBackend } from '@/lib/backendProxy';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; slug: string[] }> },
) {
  const { id, slug } = await context.params;
  return proxyToBackend(request, `/api/live-classes/${id}/${slug.join('/')}`);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; slug: string[] }> },
) {
  const { id, slug } = await context.params;
  return proxyToBackend(request, `/api/live-classes/${id}/${slug.join('/')}`);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; slug: string[] }> },
) {
  const { id, slug } = await context.params;
  return proxyToBackend(request, `/api/live-classes/${id}/${slug.join('/')}`);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; slug: string[] }> },
) {
  const { id, slug } = await context.params;
  return proxyToBackend(request, `/api/live-classes/${id}/${slug.join('/')}`);
}
