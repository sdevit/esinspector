import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';
export function useExplorer(clusterId: number) {
  return useQuery({ queryKey: ['cluster', clusterId, 'explorer'], queryFn: () => api.explorer(clusterId), enabled: !!clusterId });
}
