// ============================================================================
// AiYpan LMS — SYSTEM, AUDIT & NOTIFICATION SERVICE CONTRACT
// ============================================================================

import { AuditLogEntry, SystemServiceHealth, NotificationItem } from '@/types/rbac';

export const systemService = {
  async getAuditLogs(): Promise<AuditLogEntry[]> {
    return [];
  },

  async getSystemHealth(): Promise<SystemServiceHealth[]> {
    return [];
  },

  async getNotifications(): Promise<NotificationItem[]> {
    return [];
  },
};
