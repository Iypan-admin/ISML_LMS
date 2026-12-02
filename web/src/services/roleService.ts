// ============================================================================
// AiYpan LMS — ROLE & PERMISSION MATRIX SERVICE CONTRACT
// ============================================================================

import { RoleDefinition, PermissionId } from '@/types/rbac';

export const roleService = {
  async getRoles(): Promise<RoleDefinition[]> {
    return [];
  },

  async getRoleById(_id: string): Promise<RoleDefinition | null> {
    return null;
  },

  async updateRolePermissions(roleId: string, _permissions: PermissionId[]): Promise<RoleDefinition> {
    throw new Error(`Role ${roleId} not found`);
  },
};
