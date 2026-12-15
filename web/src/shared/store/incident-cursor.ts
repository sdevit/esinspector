import { useSyncExternalStore } from 'react';

type Snapshot = { clusterId?: number; timestamp?: number; source?: 'slow-log' | 'gc-log' | 'performance' };
type State = Snapshot & { setCursor: (clusterId: number, timestamp: number, source: Snapshot['source']) => void; clearCursor: (clusterId: number) => void };
let snapshot: Snapshot = {};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
const getSnapshot = () => snapshot;
function setCursor(clusterId: number, timestamp: number, source: Snapshot['source']) { if (!Number.isFinite(timestamp)) return; snapshot = { clusterId, timestamp, source }; listeners.forEach(listener => listener()); }
function clearCursor(clusterId: number) { if (snapshot.clusterId !== clusterId) return; snapshot = {}; listeners.forEach(listener => listener()); }
export function useIncidentCursor<T>(selector: (state: State) => T): T {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return selector({ ...state, setCursor, clearCursor });
}
