import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
export function useInspectionHistory(clusterId: number) {
  return useQuery({ queryKey: ['cluster', clusterId, 'inspection-history'], queryFn: () => api.history(clusterId), enabled: !!clusterId });
}
