export function sanitizePhone10(value: string): string {
  return value.replace(/\D/g, '').slice(0, 10);
}

export function isValidPhone10(value: string): boolean {
  return /^[0-9]{10}$/.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function friendlyError(err: any, fallback = 'Something went wrong. Please try again.'): string {
  const msg = String(err?.message || err || '').trim();
  if (!msg || msg.includes('<!DOCTYPE') || msg.includes('non-JSON') || msg.includes('Failed to fetch')) {
    return fallback;
  }
  return msg;
}
