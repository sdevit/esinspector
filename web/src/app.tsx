import React from 'react';
import { QueryProvider } from '@/shared/providers/QueryProvider';

export function rootContainer(container: React.ReactNode) {
  return <QueryProvider>{container}</QueryProvider>;
}
