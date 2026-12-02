// ============================================================================
// AiYpan LMS — ACADEMIC HIERARCHY SERVICE CONTRACT
// Department → Program → Batch → Semester → Subject → Module → Topic
// ============================================================================

import {
  Department,
  Program,
  Batch,
  Semester,
  Subject,
  AcademicModule,
  AcademicTopic,
} from '@/types/rbac';

export const academicService = {
  // Departments
  async getDepartments(): Promise<Department[]> {
    return [];
  },

  // Programs
  async getPrograms(_departmentId?: string): Promise<Program[]> {
    const res = await fetch('/api/portals/courses');
    if (!res.ok) return [];
    const json = await res.json();
    return Array.isArray(json?.data) ? json.data : [];
  },

  // Batches
  async getBatches(programId?: string): Promise<Batch[]> {
    const res = await fetch('/api/portals/batches');
    if (!res.ok) return [];
    const json = await res.json();
    const data: Batch[] = Array.isArray(json?.data) ? json.data : [];
    if (programId && programId !== 'ALL') {
      return data.filter((b) => b.programId === programId);
    }
    return data;
  },

  // Semesters
  async getSemesters(_programId?: string): Promise<Semester[]> {
    return [];
  },

  // Subjects
  async getSubjects(_programId?: string, _semesterNumber?: number): Promise<Subject[]> {
    return [];
  },

  // Modules
  async getModules(_subjectId?: string): Promise<AcademicModule[]> {
    return [];
  },

  // Topics
  async getTopics(_moduleId?: string): Promise<AcademicTopic[]> {
    return [];
  },
};
