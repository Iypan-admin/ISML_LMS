import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tenantContext, TenantContextData } from './tenant-context';

const GLOBAL_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN_HEAD',
  'ACADEMIC_MANAGER',
  'FINANCE',
  'SALES',
]);

@Injectable()
export class TenantInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const user = req?.user;
    const role = (user?.role || '').toUpperCase();
    const isGlobalRole = GLOBAL_ROLES.has(role);

    // Only global roles may override tenant via header; otherwise strictly use JWT claim
    const headerTenant =
      (req?.headers?.['x-tenant-id'] as string) ||
      (req?.headers?.['x-institution-id'] as string);
    const jwtTenant = user?.tenantId || user?.campusId;
    const tenantId = isGlobalRole ? headerTenant || jwtTenant : jwtTenant;

    const store: TenantContextData = {
      tenantId: tenantId || undefined,
      userId: user?.sub || user?.id,
      role: role || undefined,
      isGlobalRole,
    };

    return new Observable((subscriber) => {
      tenantContext.run(store, () => {
        next.handle().subscribe({
          next: (val) => subscriber.next(val),
          error: (err) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });
      });
    });
  }
}
