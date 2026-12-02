import { proxyToBackend } from '@/lib/backendProxy';

export async function GET(request: Request) {
  return proxyToBackend(request, '/api/portals/student-fees');
}

export async function POST(request: Request) {
  return proxyToBackend(request, '/api/portals/student-fees');
}

export async function PATCH(request: Request) {
  return proxyToBackend(request, '/api/portals/student-fees');
}

export async function DELETE(request: Request) {
  return proxyToBackend(request, '/api/portals/student-fees');
}
