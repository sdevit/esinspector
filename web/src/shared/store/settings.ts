import { useSyncExternalStore } from 'react';

type Preferences = {
  theme: 'light' | 'dark' | 'system';
  layout: 'comfortable' | 'compact';
  sidebarCollapsed: boolean;
  setTheme: (theme: Preferences['theme']) => void;
  setLayout: (layout: Preferences['layout']) => void;
  setSidebarCollapsed: (value: boolean) => void;
};
type Snapshot = Pick<Preferences, 'theme' | 'layout' | 'sidebarCollapsed'>;
const STORAGE_KEY = 'esinspector-preferences';
const listeners = new Set<() => void>();
function readInitial(): Snapshot {
  const defaults: Snapshot = { theme: 'light', layout: 'comfortable', sidebarCollapsed: false };
  if (typeof window === 'undefined') return defaults;
  try { return { ...defaults, ...JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}') }; } catch { return defaults; }
}
let snapshot = readInitial();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
const getSnapshot = () => snapshot;
function update(patch: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...patch };
  if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  listeners.forEach(listener => listener());
}
const actions = {
  setTheme: (theme: Snapshot['theme']) => update({ theme }),
  setLayout: (layout: Snapshot['layout']) => update({ layout }),
  setSidebarCollapsed: (sidebarCollapsed: boolean) => update({ sidebarCollapsed }),
};
export function useSettingsStore<T>(selector: (state: Preferences) => T): T {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return selector({ ...state, ...actions });
}
