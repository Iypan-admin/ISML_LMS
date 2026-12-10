import { proxyToBackend } from '@/lib/backendProxy';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return proxyToBackend(
    request,
    `/api/portals/queues/dlq/${encodeURIComponent(id)}/replay`
  );
}
