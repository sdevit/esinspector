import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './confirm-dialog';

describe('ConfirmDialog', () => {
  it('requires an explicit confirmation and exposes a destructive action', async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Delete cluster?" description="This cannot be undone." confirmLabel="Delete" cancelLabel="Cancel" onConfirm={onConfirm}/>);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', {name:'Delete'}));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', {name:'Cancel'}));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
