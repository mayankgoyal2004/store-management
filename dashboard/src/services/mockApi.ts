import { ErpDataset } from '@/types/erp';
import { createSeedData } from '@/data/seedData';

const STORAGE_KEY = 'freshmart_erp_v1_data';

/**
 * Mock Service Layer backed by LocalStorage.
 * Replace these methods with real REST / Fastify API calls when migrating to a backend.
 */
export const mockApi = {
  loadDataset(): ErpDataset {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw) as ErpDataset;
      }
    } catch {
      // Fallback to fresh seed data on storage error
    }
    const seed = createSeedData();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
    return seed;
  },

  saveDataset(data: ErpDataset): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors in demo mode
    }
  },

  resetDataset(): ErpDataset {
    const seed = createSeedData();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
    return seed;
  },

  async fetchSummaryAsync(): Promise<{ syncedAt: string; status: 'healthy' }> {
    await new Promise((r) => setTimeout(r, 120));
    return { syncedAt: new Date().toISOString(), status: 'healthy' };
  },
};
