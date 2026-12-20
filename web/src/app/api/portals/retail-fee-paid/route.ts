import { NextRequest } from 'next/server';
import { proxyToBackend } from '@/lib/backendProxy';

export async function POST(req: NextRequest) {
  if (!req.headers.get('authorization')) {
    const cookieToken =
      req.cookies.get('isml_token')?.value || req.cookies.get('token')?.value;
    if (cookieToken) {
      const headers = new Headers(req.headers);
      headers.set('authorization', `Bearer ${cookieToken}`);
      const bodyText = await req.text();
      const authedReq = new Request(req.url, {
        method: req.method,
        headers,
        body: bodyText || undefined,
      });
      return proxyToBackend(authedReq, '/api/portals/retail-fee-paid');
    }
  }
  return proxyToBackend(req, '/api/portals/retail-fee-paid');
}
