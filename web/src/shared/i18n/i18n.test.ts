import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import i18n from './index';
import { useSettingsStore } from '@/shared/store/settings';

describe('application internationalization', () => {
  beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage('en-US');
  });

  it('loads lazy feature catalogs without adding them to the application shell', async () => {
    await import('./features');
    await i18n.changeLanguage('zh-CN');
    expect(i18n.t('Node topology', { ns: 'features' })).toBe('节点拓扑');
    await i18n.changeLanguage('en-US');
    expect(i18n.t('Node topology', { ns: 'features' })).toBe('Node topology');
  });

  it('switches languages immediately and persists the preference', async () => {
    const { result } = renderHook(() => useSettingsStore(state => ({ language: state.language, setLanguage: state.setLanguage })));
    act(() => result.current.setLanguage('zh-CN'));
    await waitFor(() => expect(i18n.language).toBe('zh-CN'));
    expect(result.current.language).toBe('zh-CN');
    expect(i18n.t('Overview')).toBe('总览');
    expect(JSON.parse(localStorage.getItem('esinspector-preferences') || '{}').language).toBe('zh-CN');
    act(() => result.current.setLanguage('en-US'));
    await waitFor(() => expect(i18n.language).toBe('en-US'));
    expect(i18n.t('Overview')).toBe('Overview');
  });
});
