// Shared client-side store for Course Modules & Uploaded Curriculum Materials
// Syncs across Academic Manager, Super Admin, Tutor, and Student portals.

export interface CurriculumMaterial {
  id: string;
  title: string;
  type: 'PDF' | 'VIDEO' | 'AUDIO' | 'LINK' | 'DOC';
  url?: string;
  fileName?: string;
  uploadedAt: string;
}

export interface CurriculumModule {
  id: string;
  courseId: string;
  courseName?: string;
  title: string;
  description?: string;
  order: number;
  materials: CurriculumMaterial[];
}

const STORAGE_KEY = 'aiypan_curriculum_modules_v1';

function readModules(): CurriculumModule[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeModules(modules: CurriculumModule[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(modules));
    window.dispatchEvent(new Event('aiypan_curriculum_updated'));
  } catch {}
}

export const curriculumStore = {
  getAllModules(): CurriculumModule[] {
    return readModules();
  },

  getModulesForCourse(courseId?: string, courseName?: string): CurriculumModule[] {
    const all = readModules();
    if (!courseId && !courseName) return all;
    return all.filter(
      (m) =>
        (courseId && m.courseId === courseId) ||
        (courseName && m.courseName?.toLowerCase() === courseName.toLowerCase())
    );
  },

  addModule(mod: Omit<CurriculumModule, 'id' | 'materials' | 'order'>): CurriculumModule {
    const all = readModules();
    const courseMods = all.filter((m) => m.courseId === mod.courseId);
    const created: CurriculumModule = {
      ...mod,
      id: `mod-${Date.now()}`,
      order: courseMods.length + 1,
      materials: [],
    };
    writeModules([...all, created]);
    return created;
  },

  addMaterial(moduleId: string, mat: Omit<CurriculumMaterial, 'id' | 'uploadedAt'>): CurriculumMaterial | null {
    const all = readModules();
    const idx = all.findIndex((m) => m.id === moduleId);
    if (idx === -1) return null;
    const created: CurriculumMaterial = {
      ...mat,
      id: `mat-${Date.now()}`,
      uploadedAt: new Date().toISOString(),
    };
    all[idx] = {
      ...all[idx],
      materials: [...(all[idx].materials || []), created],
    };
    writeModules(all);
    return created;
  },
};
