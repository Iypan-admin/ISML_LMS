import { proxyToBackend } from '@/lib/backendProxy';

export async function GET(request: Request) {
  return proxyToBackend(request, '/api/portals/rag/eval');
}

export async function POST(request: Request) {
  return proxyToBackend(request, '/api/portals/rag/eval');
}
