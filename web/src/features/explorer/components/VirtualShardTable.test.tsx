import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { VirtualShardTable } from './VirtualShardTable';
import { fireEvent, screen } from '@testing-library/react';
import type { ExplorerShard } from '@/services/api';
import i18n from '@/shared/i18n';

function makeShards(count: number): ExplorerShard[] {
  return Array.from({ length: count }, (_, index) => ({
    index: `logs-${String(index).padStart(6, '0')}`, shard: String(index % 12), primary: index % 2 ? 'r' : 'p',
    state: index % 101 === 0 ? 'UNASSIGNED' : 'STARTED', docs: String(index * 100), store: String(index * 1024),
    ip: '127.0.0.1', node: `node-${index % 8}`, unassigned_reason: index % 101 === 0 ? 'NODE_LEFT' : '',
  }));
}

describe('VirtualShardTable', () => {
  it('translates table headers when the application language changes', async () => {
    await i18n.changeLanguage('zh-CN');
    const { container } = render(<VirtualShardTable data={makeShards(10)} total={10} height={480}/>);
    await waitFor(() => expect([...container.querySelectorAll('thead th')].map(cell => cell.textContent)).toContain('索引'));
    expect(container.querySelector('thead')?.textContent).toContain('分片');
    expect(container.querySelector('tbody')?.textContent).toContain('主分片');
  });


  it('uses a compact icon-only column settings control', async () => {
    await i18n.changeLanguage('en-US');
    render(<VirtualShardTable data={makeShards(3)} total={3}/>);
    const trigger = screen.getByRole('button', { name: 'Column settings' });
    expect(trigger.textContent).toBe('');
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Visible columns' })).toBeTruthy();
  });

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
