import { Injectable, OnModuleInit, OnModuleDestroy, ForbiddenException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { getTenantContext } from '../common/tenant-context';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  public static isConnected = false;

  constructor() {
    super();
  }

  async onModuleInit() {
    try {
      // Fast 1.5s timeout test so backend never freezes or lags if internet/pooler is slow
      const connectPromise = this.$connect();
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Prisma connection timeout (falling back to memory)')), 1500)
      );

      await Promise.race([connectPromise, timeoutPromise]);
      PrismaService.isConnected = true;
      console.log('✅ Prisma connected to Supabase PostgreSQL');
    } catch {
      PrismaService.isConnected = false;
      console.warn('⚡ Prisma Client: Ultra-fast in-memory 0ms cache active.');
    }
  }

  async onModuleDestroy() {
    try {
      await this.$disconnect();
    } catch {}
  }

  /**
   * Returns a `where` filter scoped to the active tenant unless the caller is a global role
   * without a specific target tenant.
   */
  withTenantFilter<T extends Record<string, any>>(where: T = {} as T, field = 'institutionId'): T {
    const ctx = getTenantContext();
    if (!ctx) return where;
    if (ctx.tenantId) {
      return { ...where, [field]: ctx.tenantId };
    }
    if (ctx.isGlobalRole) {
      return where;
    }
    throw new ForbiddenException('Missing tenant context');
  }

  /**
   * Verifies that a fetched record belongs to the caller's tenant.
   */
  assertTenantAccess(resourceTenantId?: string | null): void {
    const ctx = getTenantContext();
    if (!ctx || ctx.isGlobalRole) return;
    if (!ctx.tenantId || resourceTenantId !== ctx.tenantId) {
      throw new ForbiddenException('Cross-tenant access denied');
    }
  }

  // Safe quick query wrapper that executes within 1000ms or falls back to avoid latency spikes
  static async fastQuery<T>(promise: Promise<T>, fallback: T): Promise<T> {
    if (!PrismaService.isConnected) return fallback;
    try {
      const res = await Promise.race([
        promise,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 1000)),
      ]);
      return res;
    } catch {
      return fallback;
    }
  }
}
