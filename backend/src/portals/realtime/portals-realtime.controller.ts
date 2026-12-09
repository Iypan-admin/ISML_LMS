import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  MessageEvent,
  Post,
  Req,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard';
import { RealtimeEventBusService } from '../../common/realtime-event-bus.service';

const ALLOWED_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN_HEAD',
  'ACADEMIC_MANAGER',
  'FINANCE',
  'SALES',
  'COLLEGE_ADMIN',
  'SCHOOL_ADMIN',
]);

const GLOBAL_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN_HEAD',
  'ACADEMIC_MANAGER',
  'FINANCE',
  'SALES',
]);

const ALLOWED_EVENT_TYPES = new Set([
  'UPDATE',
  'COURSES_UPDATED',
  'BATCHES_UPDATED',
  'LIVE_CLASSES_UPDATED',
  'FACULTY_ASSIGNED',
  'APPROVAL_SUBMITTED',
  'APPROVAL_REVIEWED',
  'STUDENT_ENROLLED',
  'STUDENT_FEE_PAYMENT_SUCCESS',
  'CREDENTIALS_DISPATCHED',
  'BATCH_CREDENTIALS_DISPATCHED',
  'TUTOR_CREDENTIALS_DISPATCHED',
]);

@Controller('api/portals')
export class PortalsRealtimeController {
  constructor(private readonly eventBus: RealtimeEventBusService) {}

  @Sse('stream')
  streamEvents(): Observable<MessageEvent> {
    const initial$ = new Observable<any>((subscriber) => {
      subscriber.next({
        type: 'CONNECTED',
        payload: { message: 'Realtime stream established' },
        timestamp: new Date().toISOString(),
      });
    });

    const ping$ = new Observable<any>((subscriber) => {
      const interval = setInterval(() => {
        subscriber.next({
          type: 'PING',
          timestamp: new Date().toISOString(),
        });
      }, 15000);
      return () => clearInterval(interval);
    });

    return new Observable<MessageEvent>((subscriber) => {
      const subInitial = initial$.subscribe((evt) => subscriber.next({ data: evt } as MessageEvent));
      const subPing = ping$.subscribe((evt) => subscriber.next({ data: evt } as MessageEvent));
      const subEvents = this.eventBus.stream().subscribe((evt) => subscriber.next({ data: evt } as MessageEvent));

      return () => {
        subInitial.unsubscribe();
        subPing.unsubscribe();
        subEvents.unsubscribe();
      };
    });
  }

  @UseGuards(JwtAuthGuard)
  @Post('webhook/trigger')
  async triggerWebhook(@Req() req: any, @Body() body: { eventType: string; data?: any }) {
    const userRole = (req.user?.role || '').toUpperCase();
    if (!ALLOWED_ROLES.has(userRole)) {
      throw new ForbiddenException('Insufficient permissions to trigger realtime event.');
    }

    const isGlobalRole = GLOBAL_ROLES.has(userRole);
    const jwtTenantId = req.user?.campusId || req.user?.tenantId;
    if (!isGlobalRole && !jwtTenantId) {
      throw new ForbiddenException('Missing tenant context.');
    }

    const eventType = typeof body?.eventType === 'string' ? body.eventType.trim() : '';
    if (!eventType || !ALLOWED_EVENT_TYPES.has(eventType)) {
      throw new BadRequestException('Invalid or unsupported eventType.');
    }

    const requestedTenant = body?.data?.tenantId || body?.data?.institutionId;
    if (!isGlobalRole && requestedTenant && requestedTenant !== jwtTenantId) {
      throw new ForbiddenException('Cannot broadcast event for another tenant.');
    }

    const safeData =
      body?.data && typeof body.data === 'object'
        ? { ...body.data, tenantId: isGlobalRole ? body.data.tenantId || null : jwtTenantId }
        : { tenantId: isGlobalRole ? null : jwtTenantId };

    this.eventBus.publish(eventType, safeData);
    return { status: 'success', message: 'Webhook event dispatched and broadcasted to all connected clients' };
  }
}
