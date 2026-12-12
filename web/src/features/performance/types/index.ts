export type PerformanceSample = {
  cluster_id: number; node_id: string; node_name: string; observed_at: string;
  cpu_percent: number; heap_used_percent: number; heap_used_bytes: number; heap_max_bytes: number;
  gc_count: Record<string, number>; gc_time_millis: Record<string, number>; search_query_total: Record<string, number>; search_query_time_millis: Record<string, number>; indexing_total: Record<string, number>; indexing_time_millis: Record<string, number>;
  thread_pool_queue: Record<string, number>; thread_pool_active: Record<string, number>; thread_pool_rejected: Record<string, number>;
  fs_read_operations: number; fs_read_bytes: number; fs_write_operations: number; fs_write_bytes: number; fs_available_bytes: number; fs_io_available: boolean; fs_available: boolean;
};
export type PerformanceTrend = { node_id: string; node_name: string; samples: PerformanceSample[]; rejected_delta: number; rejected_per_second: number; fs_read_bytes_delta: number; fs_write_bytes_delta: number; fs_read_operations_delta: number; fs_write_operations_delta: number; gc_count_delta: number; gc_time_delta_millis: number; search_query_count_delta:number; search_query_time_delta_millis:number; search_avg_latency_millis:number; indexing_count_delta:number; indexing_time_delta_millis:number; indexing_avg_latency_millis:number; gc_available: boolean; thread_pool_available: boolean; fs_io_available: boolean; counter_reset: boolean };
export type PerformanceFinding = { message_code?: string; message_params?: Record<string, unknown>; code: string; severity: 'critical' | 'warning' | 'info'; node_id: string; node_name: string; summary: string; recommendation: string; observed_at: string };
export type PerformanceResponse = { cluster_id: number; range: string; retention_minutes: number; hot_window_minutes: number; generated_at: string; trends: PerformanceTrend[]; findings: PerformanceFinding[] };
