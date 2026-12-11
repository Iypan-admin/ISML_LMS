import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DurableEmailQueueService } from '../notifications/durable-email-queue.service';
import { RealtimeEventBusService } from './realtime-event-bus.service';
import {
  getCorrelationId,
  redactSensitive,
  StructuredLoggerService,
} from './structured-logger.service';

export type AlertSeverity = 'WARN' | 'CRITICAL';

export interface SystemAlert {
  id: string;
  severity: AlertSeverity;
  code: string;
  source: string;
  message: string;
  requestId?: string;
  metadata?: Record<string, any>;
  timestamp: string;
}

export interface EmitAlertInput {
  severity: AlertSeverity;
  code: string;
  source: string;
  message: string;
  requestId?: string;
  metadata?: Record<string, any>;
  bypassCooldown?: boolean;
}

const MAX_ALERT_RING_SIZE = 200;
const DEFAULT_ALERT_COOLDOWN_MS = 300_000;
const WEBHOOK_TIMEOUT_MS = 5_000;

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class AlertingService {
  private readonly alerts: SystemAlert[] = [];
  private readonly lastEmittedAt = new Map<string, number>();

  constructor(
    @Optional() private readonly logger?: StructuredLoggerService,
    @Optional() private readonly eventBus?: RealtimeEventBusService,
    @Optional() private readonly emailQueue?: DurableEmailQueueService,
  ) {}

  async emitAlert(input: EmitAlertInput): Promise<SystemAlert | null> {
    const now = Date.now();
    const dedupKey = `${input.code}:${input.source}`;
    const cooldownMs = this.getCooldownMs();

    if (!input.bypassCooldown) {
      const last = this.lastEmittedAt.get(dedupKey);
      if (last !== undefined && now - last < cooldownMs) {
        return null;
      }
    }

    this.lastEmittedAt.set(dedupKey, now);

    const requestId = input.requestId ?? getCorrelationId();
    const sanitizedMetadata =
      input.metadata !== undefined
        ? (redactSensitive(input.metadata) as Record<string, any>)
        : undefined;

    const alert: SystemAlert = {
      id: `alert-${randomUUID()}`,
      severity: input.severity,
      code: input.code,
      source: input.source,
      message: String(redactSensitive(input.message)),
      ...(requestId ? { requestId } : {}),
      ...(sanitizedMetadata !== undefined ? { metadata: sanitizedMetadata } : {}),
      timestamp: new Date(now).toISOString(),
    };

    this.alerts.unshift(alert);
    if (this.alerts.length > MAX_ALERT_RING_SIZE) {
      this.alerts.length = MAX_ALERT_RING_SIZE;
    }

    this.logAlert(alert);
    this.publishAlertEvent(alert);
    this.dispatchWebhookIfConfigured(alert);
    this.enqueueAdminEmailIfConfigured(alert);

    return alert;
  }

  getRecentAlerts(limit = 50): SystemAlert[] {
    if (!Number.isFinite(limit) || limit <= 0) {
      return [];
    }
    const safeLimit = Math.min(Math.floor(limit), MAX_ALERT_RING_SIZE);
    return this.alerts.slice(0, safeLimit).map((a) => ({ ...a }));
  }

  private getCooldownMs(): number {
    const rawEnv = process.env.ALERT_COOLDOWN_MS;
    if (rawEnv === undefined || rawEnv.trim() === '') {
      return DEFAULT_ALERT_COOLDOWN_MS;
    }
    const parsed = Number(rawEnv);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
    return DEFAULT_ALERT_COOLDOWN_MS;
  }

  private logAlert(alert: SystemAlert): void {
    const logMeta = {
      alertId: alert.id,
      severity: alert.severity,
      code: alert.code,
      source: alert.source,
      requestId: alert.requestId ?? null,
      metadata: alert.metadata ?? null,
    };

    if (alert.severity === 'CRITICAL') {
      this.logger?.error(
        `[ALERT:${alert.code}] ${alert.message}`,
        logMeta,
        'AlertingService',
      );
      return;
    }

    this.logger?.warn(
      `[ALERT:${alert.code}] ${alert.message}`,
      logMeta,
      'AlertingService',
    );
  }

  private publishAlertEvent(alert: SystemAlert): void {
    try {
      this.eventBus?.publish('SYSTEM_ALERT', alert);
    } catch {
      // Never allow SSE failures to disrupt alert emission
    }
  }

  private dispatchWebhookIfConfigured(alert: SystemAlert): void {
    const webhookUrl = process.env.ALERT_WEBHOOK_URL?.trim();
    if (!webhookUrl) {
      return;
    }

    void this.sendWebhook(webhookUrl, alert);
  }

  private async sendWebhook(
    webhookUrl: string,
    alert: SystemAlert,
  ): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, WEBHOOK_TIMEOUT_MS);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(alert),
        signal: controller.signal,
      });

      if (!response.ok) {
        this.logger?.warn(
          `Alert webhook responded with HTTP ${response.status}`,
          { alertId: alert.id, code: alert.code, status: response.status },
          'AlertingService',
        );
      }
    } catch (err: any) {
      this.logger?.warn(
        `Alert webhook delivery failed: ${err?.message || String(err)}`,
        { alertId: alert.id, code: alert.code },
        'AlertingService',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private enqueueAdminEmailIfConfigured(alert: SystemAlert): void {
    const rawRecipients = process.env.ALERT_EMAIL_TO?.trim();
    if (!rawRecipients || !this.emailQueue) {
      return;
    }

    const recipients = rawRecipients
      .split(',')
      .map((addr) => addr.trim())
      .filter(Boolean);

    if (recipients.length === 0) {
      return;
    }

    const subject = `[${alert.severity}] ${alert.code} - ${alert.source}`;
    const metadataBlock = alert.metadata
      ? `<pre>${escapeHtml(JSON.stringify(alert.metadata, null, 2))}</pre>`
      : '';
    const html = [
      `<h3>System Alert (${escapeHtml(alert.severity)})</h3>`,
      `<p><strong>Code:</strong> ${escapeHtml(alert.code)}</p>`,
      `<p><strong>Source:</strong> ${escapeHtml(alert.source)}</p>`,
      `<p><strong>Message:</strong> ${escapeHtml(alert.message)}</p>`,
      alert.requestId
        ? `<p><strong>Request ID:</strong> ${escapeHtml(alert.requestId)}</p>`
        : '',
      `<p><strong>Timestamp:</strong> ${escapeHtml(alert.timestamp)}</p>`,
      metadataBlock,
    ]
      .filter(Boolean)
      .join('\n');

    for (const to of recipients) {
      try {
        void Promise.resolve(
          this.emailQueue.enqueueJob({
            to,
            subject,
            html,
            emailType: 'SYSTEM_ALERT',
            idempotencyKey: `alert:${alert.id}:${to}`,
          }),
        ).catch((err: any) => {
          this.logger?.warn(
            `Failed to enqueue alert email: ${err?.message || String(err)}`,
            { alertId: alert.id, to },
            'AlertingService',
          );
        });
      } catch (err: any) {
        this.logger?.warn(
          `Failed to enqueue alert email: ${err?.message || String(err)}`,
          { alertId: alert.id, to },
          'AlertingService',
        );
      }
    }
  }
}
