import { NextRequest } from 'next/server';
import { proxyToBackend } from '@/lib/backendProxy';

export async function GET(request: NextRequest) {
  return proxyToBackend(request, '/api/portals/student/profile');
}

export async function POST(request: NextRequest) {
  return proxyToBackend(request, '/api/portals/student/profile');
}

export async function PATCH(request: NextRequest) {
  return proxyToBackend(request, '/api/portals/student/profile');
}
