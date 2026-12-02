// ============================================================================
// AiYpan LMS — USER & STUDENT MANAGEMENT API SERVICE CONTRACT
// Production Backend Integration Layer for IAM & College-Wise Student Operations
// ============================================================================

import { SuperAdminUser, StudentUser, PermissionId, UserStatus } from '@/types/rbac';

export interface UserFilterParams {
  roleId?: string;
  collegeId?: string;
  departmentId?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface StudentFilterParams {
  collegeId?: string;
  departmentId?: string;
  programId?: string;
  batchId?: string;
  semesterNumber?: number;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const userService = {
  // ─── USER DIRECTORY ───
  async getUsers(params?: UserFilterParams): Promise<SuperAdminUser[]> {
    const res = await fetch('/api/portals/users');
    if (!res.ok) return [];
    const json = await res.json();
    let data: SuperAdminUser[] = Array.isArray(json?.data) ? json.data : [];
    if (params?.roleId && params.roleId !== 'ALL') {
      data = data.filter((u) => u.roleId === params.roleId);
    }
    if (params?.collegeId && params.collegeId !== 'ALL') {
      data = data.filter((u) => u.collegeId === params.collegeId);
    }
    if (params?.departmentId && params.departmentId !== 'ALL') {
      data = data.filter((u) => u.departmentId === params.departmentId);
    }
    if (params?.status && params.status !== 'ALL') {
      data = data.filter((u) => u.status === params.status);
    }
    if (params?.search) {
      const q = params.search.toLowerCase();
      data = data.filter(
        (u) =>
          u.name?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          u.id?.toLowerCase().includes(q) ||
          u.roleName?.toLowerCase().includes(q)
      );
    }
    return data;
  },

  async getUserById(id: string): Promise<SuperAdminUser | null> {
    const users = await this.getUsers();
    return users.find((u) => u.id === id) || null;
  },

  async createUser(userPayload: Omit<SuperAdminUser, 'id' | 'createdAt' | 'lastLoginAt'>): Promise<SuperAdminUser> {
    const res = await fetch('/api/portals/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userPayload),
    });
    if (!res.ok) throw new Error('Failed to create user');
    const json = await res.json();
    return json?.data;
  },

  async updateUserRole(
    userId: string,
    roleId: string,
    roleName: string,
    permissions: PermissionId[]
  ): Promise<SuperAdminUser> {
    const res = await fetch('/api/portals/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: userId, roleId, roleName, permissions }),
    });
    if (!res.ok) throw new Error('Failed to update user role');
    const json = await res.json();
    return json?.data;
  },

  async updateUserStatus(userId: string, status: UserStatus): Promise<SuperAdminUser> {
    const res = await fetch('/api/portals/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: userId, status }),
    });
    if (!res.ok) throw new Error('Failed to update user status');
    const json = await res.json();
    return json?.data;
  },

  async resetPassword(userId: string): Promise<{ success: boolean; emailDelivered: boolean }> {
    const res = await fetch('/api/portals/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    return { success: res.ok, emailDelivered: res.ok };
  },

  // ─── STUDENT DIRECTORY ───
  async getStudents(params?: StudentFilterParams): Promise<StudentUser[]> {
    const res = await fetch('/api/portals/students');
    if (!res.ok) return [];
    const json = await res.json();
    let data: StudentUser[] = Array.isArray(json?.data) ? json.data : [];

    if (params?.collegeId && params.collegeId !== 'ALL') {
      data = data.filter((s) => s.collegeId === params.collegeId);
    }
    if (params?.departmentId && params.departmentId !== 'ALL') {
      data = data.filter((s) => s.departmentId === params.departmentId);
    }
    if (params?.programId && params.programId !== 'ALL') {
      data = data.filter((s) => s.programId === params.programId);
    }
    if (params?.batchId && params.batchId !== 'ALL') {
      data = data.filter((s) => s.batchId === params.batchId);
    }
    if (params?.semesterNumber && params.semesterNumber !== 0) {
      data = data.filter((s) => s.semesterNumber === params.semesterNumber);
    }
    if (params?.status && params.status !== 'ALL') {
      data = data.filter((s) => s.status === params.status);
    }
    if (params?.search) {
      const q = params.search.toLowerCase();
      data = data.filter(
        (s) =>
          s.name?.toLowerCase().includes(q) ||
          s.email?.toLowerCase().includes(q) ||
          s.studentId?.toLowerCase().includes(q) ||
          s.programName?.toLowerCase().includes(q)
      );
    }
    return data;
  },

  async getStudentById(id: string): Promise<StudentUser | null> {
    const students = await this.getStudents();
    return students.find((s) => s.id === id || s.studentId === id) || null;
  },

  async updateStudentStatus(studentId: string, status: UserStatus): Promise<StudentUser> {
    const res = await fetch('/api/portals/students', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: studentId, status }),
    });
    if (!res.ok) throw new Error('Failed to update student status');
    const json = await res.json();
    return json?.data;
  },
};
