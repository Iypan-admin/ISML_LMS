import { proxyToBackend } from '@/lib/backendProxy';

export async function GET(request: Request) {
  return proxyToBackend(request, '/api/portals/telemetry/tenant-policies');
}

export async function PUT(request: Request) {
  return proxyToBackend(request, '/api/portals/telemetry/tenant-policies');
}
