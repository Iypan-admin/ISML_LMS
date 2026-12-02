// ============================================================================
// AiYpan LMS — COURSE & CLASS SERVICE CONTRACT
// ============================================================================

import { CourseSummary, ClassSessionItem, AssessmentItem } from '@/types/rbac';

export const courseService = {
  async getCourses(): Promise<CourseSummary[]> {
    const res = await fetch('/api/portals/courses');
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : [];
  },

  async getClasses(): Promise<ClassSessionItem[]> {
    const res = await fetch('/api/live-classes');
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
  },

  async getAssessments(): Promise<AssessmentItem[]> {
    const res = await fetch('/api/portals/assessments');
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : [];
  },

  async toggleCoursePublish(id: string): Promise<CourseSummary> {
    const courses = await this.getCourses();
    const course = courses.find((c) => c.id === id);
    if (!course) throw new Error('Course not found');
    const nextStatus = course.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    const res = await fetch('/api/portals/courses', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: nextStatus }),
    });
    if (!res.ok) throw new Error('Failed to update course status');
    const json = await res.json();
    return json?.data ?? { ...course, status: nextStatus };
  },
};
