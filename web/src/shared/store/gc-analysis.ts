import { create } from 'zustand';
import type { GCAnalysis } from '@/features/offline-analysis/lib/gc-parser';
type State = { clusterId?: number; analyses: GCAnalysis[]; setAnalyses: (clusterId: number, value: GCAnalysis[] | ((current: GCAnalysis[]) => GCAnalysis[])) => void };
export const useGCAnalysisStore = create<State>(set => ({
 clusterId: undefined, analyses: [],
 setAnalyses: (clusterId, value) => set(state => ({ clusterId, analyses: typeof value === 'function' ? (state.clusterId === clusterId ? value(state.analyses) : value([])) : value })),
}));
