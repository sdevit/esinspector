import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type Preferences = { theme: 'light' | 'dark' | 'system'; layout: 'comfortable' | 'compact'; sidebarCollapsed: boolean; setTheme: (theme: Preferences['theme']) => void; setLayout: (layout: Preferences['layout']) => void; setSidebarCollapsed: (value: boolean) => void };
export const useSettingsStore = create<Preferences>()(persist((set) => ({
 theme: 'light', layout: 'comfortable', sidebarCollapsed: false,
 setTheme: theme => set({ theme }), setLayout: layout => set({ layout }), setSidebarCollapsed: sidebarCollapsed => set({ sidebarCollapsed }),
}), { name: 'esinspector-preferences', partialize: state => ({ theme: state.theme, layout: state.layout, sidebarCollapsed: state.sidebarCollapsed }) as Preferences }));
