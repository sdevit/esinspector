import React from 'react';
import { QueryProvider } from '@/shared/providers/QueryProvider';
import { ConfigProvider, theme } from 'antd';
import { useSettingsStore } from '@/shared/store/settings';

function GlobalConfig({ children }: { children: React.ReactNode }) {
 const preference = useSettingsStore(state => state.theme);
 const dark = preference === 'dark' || (preference === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);
 return <ConfigProvider theme={{ algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { colorPrimary: '#2563eb', borderRadius: 8 } }}>{children}</ConfigProvider>;
}
export function rootContainer(container: React.ReactNode) { return <GlobalConfig><QueryProvider>{container}</QueryProvider></GlobalConfig>; }
