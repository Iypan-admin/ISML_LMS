// ============================================================================
// AiYpan LMS — INSTITUTION API SERVICE CONTRACT
// ============================================================================

import { Institution } from '@/types/rbac';

export interface InstitutionFilterParams {
  type?: string;
  status?: string;
  search?: string;
}

export const institutionService = {
  async getInstitutions(params?: InstitutionFilterParams): Promise<Institution[]> {
    const query = new URLSearchParams();
    if (params?.type && params.type !== 'ALL') query.set('type', params.type);
    const qs = query.toString();
    const res = await fetch(`/api/portals/institutions${qs ? `?${qs}` : ''}`);
    if (!res.ok) return [];
    const json = await res.json();
    let data: Institution[] = Array.isArray(json?.data) ? json.data : [];
    if (params?.status && params.status !== 'ALL') {
      data = data.filter((i) => i.status === params.status);
    }
    if (params?.search) {
      const q = params.search.toLowerCase();
      data = data.filter((i) => i.name?.toLowerCase().includes(q) || i.code?.toLowerCase().includes(q));
    }
    return data;
  },

  async getInstitutionById(id: string): Promise<Institution | null> {
    const list = await this.getInstitutions();
    return list.find((i) => i.id === id) || null;
  },

  async toggleInstitutionStatus(id: string): Promise<Institution> {
    const inst = await this.getInstitutionById(id);
    if (!inst) throw new Error('Institution not found');
    const nextStatus = inst.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const res = await fetch('/api/portals/institutions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: nextStatus }),
    });
    if (!res.ok) throw new Error('Failed to update institution status');
    const json = await res.json();
    return json?.data ?? { ...inst, status: nextStatus };
  },
};
