// ============================================================================
// AiYpan LMS — SCHEDULING & TIMETABLE SERVICE CONTRACT
// ============================================================================

import { TimetableSlot } from '@/types/rbac';

export const schedulingService = {
  async getTimetable(): Promise<TimetableSlot[]> {
    const res = await fetch('/api/portals/timetable');
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : [];
  },
};
