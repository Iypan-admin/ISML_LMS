
import { proxyToBackend } from '@/lib/backendProxy';
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyToBackend(request, `/api/portals/curriculum-sessions/${encodeURIComponent(id)}`);
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyToBackend(request, `/api/portals/curriculum-sessions/${encodeURIComponent(id)}`);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return proxyToBackend(request, `/api/portals/curriculum-sessions/${encodeURIComponent(id)}`);
}
