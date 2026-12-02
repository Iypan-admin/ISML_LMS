// ============================================================================
// AiYpan LMS — MONITORING & REPORTING SERVICE CONTRACT
// ============================================================================

import { AttendanceRecord, ResultRecord } from '@/types/rbac';

export const monitoringService = {
  async getAttendanceSummary(): Promise<AttendanceRecord[]> {
    const res = await fetch('/api/portals/attendance');
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : [];
  },

  async getResults(): Promise<ResultRecord[]> {
    const res = await fetch('/api/portals/assessments');
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : [];
  },
};
