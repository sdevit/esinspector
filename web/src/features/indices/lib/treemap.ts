import type { IndexInfo } from '@/services/api';

export type StorageMetric = 'store_bytes' | 'primary_store_bytes';
export type TreemapRect = { index: IndexInfo; x: number; y: number; width: number; height: number; bytes: number; share: number };
type Item = { index: IndexInfo; bytes: number; weight: number };
type Rect = { x: number; y: number; width: number; height: number };

/** Byte-weighted recursive partitioning: each leaf area equals its exact share of total bytes. */
export function layoutIndexTreemap(indices: IndexInfo[], metric: StorageMetric, width = 1000, height = 560): TreemapRect[] {
  const items: Item[] = indices.map(index => {
    const bytes = Number(index[metric]);
    const weight = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
    return { index, bytes: weight, weight };
  }).filter(item => item.weight > 0).sort((a, b) => b.weight - a.weight || a.index.name.localeCompare(b.index.name));
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  if (!items.length || !(total > 0) || !(width > 0) || !(height > 0)) return [];
  const result: TreemapRect[] = [];
  const partition = (subset: Item[], rect: Rect, subsetTotal: number): void => {
    if (subset.length === 1) {
      const item = subset[0];
      result.push({ ...rect, index: item.index, bytes: item.bytes, share: item.weight / total });
      return;
    }
    let split = 1;
    let firstTotal = subset[0].weight;
    while (split < subset.length - 1 && firstTotal < subsetTotal / 2) firstTotal += subset[split++].weight;
    const secondTotal = subsetTotal - firstTotal;
    const ratio = firstTotal / subsetTotal;
    if (rect.width >= rect.height) {
      const firstWidth = rect.width * ratio;
      partition(subset.slice(0, split), { x: rect.x, y: rect.y, width: firstWidth, height: rect.height }, firstTotal);
      partition(subset.slice(split), { x: rect.x + firstWidth, y: rect.y, width: rect.width - firstWidth, height: rect.height }, secondTotal);
    } else {
      const firstHeight = rect.height * ratio;
      partition(subset.slice(0, split), { x: rect.x, y: rect.y, width: rect.width, height: firstHeight }, firstTotal);
      partition(subset.slice(split), { x: rect.x, y: rect.y + firstHeight, width: rect.width, height: rect.height - firstHeight }, secondTotal);
    }
  };
  partition(items, { x: 0, y: 0, width, height }, total);
  return result;
}
