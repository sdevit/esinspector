import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { VirtualShardTable } from './VirtualShardTable';
import type { ExplorerShard } from '@/services/api';

function makeShards(count: number): ExplorerShard[] {
  return Array.from({ length: count }, (_, index) => ({
    index: `logs-${String(index).padStart(6, '0')}`, shard: String(index % 12), primary: index % 2 ? 'r' : 'p',
    state: index % 101 === 0 ? 'UNASSIGNED' : 'STARTED', docs: String(index * 100), store: String(index * 1024),
    ip: '127.0.0.1', node: `node-${index % 8}`, unassigned_reason: index % 101 === 0 ? 'NODE_LEFT' : '',
  }));
}

describe('VirtualShardTable', () => {
  it.each([200, 10_000])('bounds rendered DOM rows for %i shard records', async count => {
    const { container } = render(<VirtualShardTable data={makeShards(count)} total={50_000} height={480}/>);
    await waitFor(() => {
      const rows = container.querySelectorAll('tbody tr[data-index]');
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.length).toBeLessThanOrEqual(40);
    });
    expect(container.querySelector('.virtual-shard-hint')?.textContent).toContain(`${count.toLocaleString('en-US')}`);
  });
});
