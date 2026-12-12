import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DataGridRequestStatus } from './data-grid-controls';

describe('DataGridRequestStatus', () => {
  it('announces an upstream error and exposes retry', () => {
    const retry = vi.fn(); render(<DataGridRequestStatus loading={false} error="cluster returned 502 Bad Gateway" onRetry={retry}/>);
    expect(screen.getByRole('alert').textContent).toContain('cluster returned 502 Bad Gateway');
    fireEvent.click(screen.getByRole('button',{name:'Retry'})); expect(retry).toHaveBeenCalledOnce();
  });
  it('announces offline state and exposes retry', () => {
    const retry = vi.fn(); render(<DataGridRequestStatus loading={false} error="Unable to reach the Inspect service. Check that it is running and try again." onRetry={retry}/>);
    expect(screen.getByRole('alert').textContent).toContain('Unable to reach the Inspect service');
    fireEvent.click(screen.getByRole('button',{name:'Retry'})); expect(retry).toHaveBeenCalledOnce();
  });
  it('shows cached/partial state and keeps refresh available', () => {
    const refresh = vi.fn(); render(<DataGridRequestStatus loading={false} refreshing={false} partial onRefresh={refresh}/>);
    expect(screen.getByText('Showing cached results while updating')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Refresh'})); expect(refresh).toHaveBeenCalledOnce();
  });
  it('shows loading and empty states', () => {
    const {rerender}=render(<DataGridRequestStatus loading/>); expect(screen.getByRole('status')).toBeTruthy();
    rerender(<DataGridRequestStatus loading={false} empty/>); expect(screen.getByText('No results')).toBeTruthy();
  });
});
