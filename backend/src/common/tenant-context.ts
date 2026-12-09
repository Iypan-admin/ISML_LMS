import { AsyncLocalStorage } from 'async_hooks';
import { ForbiddenException } from '@nestjs/common';

export interface TenantContextData {
  tenantId?: string;
  userId?: string;
  role?: string;
  isGlobalRole: boolean;
}

export const tenantContext = new AsyncLocalStorage<TenantContextData>();

export function getTenantContext(): TenantContextData | undefined {
  return tenantContext.getStore();
}

export function requireTenantId(): string {
  const ctx = tenantContext.getStore();
  if (!ctx) {
    throw new ForbiddenException('Missing tenant execution context');
  }
  if (ctx.tenantId) {
    return ctx.tenantId;
  }
  if (ctx.isGlobalRole) {
    throw new ForbiddenException('Global role must specify a target tenant');
  }
  throw new ForbiddenException('Missing tenant context');
}
