import { create } from 'zustand';

type WorkspaceState = {
  clusterId?: number;
  activePage: string;
  setClusterId: (clusterId?: number) => void;
  setActivePage: (activePage: string) => void;
};

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  clusterId: undefined,
  activePage: 'overview',
  setClusterId: (clusterId) => set({ clusterId }),
  setActivePage: (activePage) => set({ activePage }),
}));
