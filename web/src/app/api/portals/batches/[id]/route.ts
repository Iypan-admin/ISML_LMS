import { NextRequest } from 'next/server';
import { proxyToBackend } from '@/lib/backendProxy';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return proxyToBackend(req, `/api/portals/batches/${encodeURIComponent(id)}`);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return proxyToBackend(req, `/api/portals/batches/${encodeURIComponent(id)}`);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return proxyToBackend(req, `/api/portals/batches/${encodeURIComponent(id)}`);
}
