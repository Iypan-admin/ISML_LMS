// ============================================================================
// AiYpan LMS — DIGITAL REPOSITORY & RESOURCE SERVICE CONTRACT
// ============================================================================

import { ResourceItem } from '@/types/rbac';

export const resourceService = {
  async getResources(): Promise<ResourceItem[]> {
    return [];
  },

  async approveResource(id: string): Promise<ResourceItem> {
    throw new Error(`Resource ${id} not found`);
  },

  async publishResource(id: string): Promise<ResourceItem> {
    throw new Error(`Resource ${id} not found`);
  },

  async archiveResource(id: string): Promise<ResourceItem> {
    throw new Error(`Resource ${id} not found`);
  },
};
