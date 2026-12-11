import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
export function useDiagnosticRules(clusterId: number) {
  return useQuery({ queryKey: ['cluster', clusterId, 'diagnostic-rules'], queryFn: () => api.diagnosticRules(clusterId), enabled: !!clusterId });
}
