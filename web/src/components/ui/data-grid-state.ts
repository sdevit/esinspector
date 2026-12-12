export type DataGridSort = { id: string; direction: 'asc' | 'desc' } | null;
export type DataGridState = {
  sorting: DataGridSort;
  pageIndex: number;
  pageSize: number;
  globalFilter: string;
  filters: Record<string, string>;
  columnVisibility: Record<string, boolean>;
};
export type DataGridQuery = {
  pageIndex: number;
  pageSize: number;
  sorting: DataGridSort;
  globalFilter: string;
  filters?: Record<string, string>;
};
export type DataGridPage<T> = { items: T[]; total: number; page: number; page_size: number };
export const DEFAULT_DATA_GRID_STATE: DataGridState = {
  sorting: null, pageIndex: 0, pageSize: 20, globalFilter: '', filters: {}, columnVisibility: {},
};

export function dataGridQueryParams(query: DataGridQuery): URLSearchParams {
  const params = new URLSearchParams();
  params.set('page', String(query.pageIndex + 1));
  params.set('page_size', String(query.pageSize));
  if (query.sorting) {
    params.set('sort', query.sorting.id);
    params.set('order', query.sorting.direction);
  }
  if (query.globalFilter.trim()) params.set('q', query.globalFilter.trim());
  for (const [key, value] of Object.entries(query.filters ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (value.trim()) params.set(key, value.trim());
  }
  return params;
}

export function dataGridQueryKey(query: DataGridQuery): readonly unknown[] {
  return ['data-grid', query.pageIndex, query.pageSize, query.sorting?.id ?? '', query.sorting?.direction ?? '', query.globalFilter.trim(), ...Object.entries(query.filters ?? {}).sort(([a], [b]) => a.localeCompare(b)).flatMap(([key, value]) => [key, value])];
}

export function parseDataGridState(value: unknown, fallback: DataGridState = DEFAULT_DATA_GRID_STATE): DataGridState {
  if (!value || typeof value !== 'object') return fallback;
  const candidate = value as Partial<DataGridState>;
  const sorting = candidate.sorting && typeof candidate.sorting.id === 'string' && (candidate.sorting.direction === 'asc' || candidate.sorting.direction === 'desc') ? candidate.sorting : fallback.sorting;
  const pageIndex = Number.isInteger(candidate.pageIndex) && (candidate.pageIndex ?? -1) >= 0 ? candidate.pageIndex! : fallback.pageIndex;
  const pageSize = Number.isInteger(candidate.pageSize) && (candidate.pageSize ?? 0) > 0 ? candidate.pageSize! : fallback.pageSize;
  const filters = candidate.filters && typeof candidate.filters === 'object' ? Object.fromEntries(Object.entries(candidate.filters).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : fallback.filters;
  const columnVisibility = candidate.columnVisibility && typeof candidate.columnVisibility === 'object' ? Object.fromEntries(Object.entries(candidate.columnVisibility).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean')) : fallback.columnVisibility;
  return { sorting, pageIndex, pageSize, globalFilter: typeof candidate.globalFilter === 'string' ? candidate.globalFilter : fallback.globalFilter, filters, columnVisibility };
}
