import { defineConfig } from '@umijs/max';

export default defineConfig({
  npmClient: 'npm',
  plugins: [],
  antd: {},
  layout: false,
  routes: [
    { path: '/', component: '@/pages/index' },
  ],
  outputPath: '.public',
  mako: {},
  hash: true,
  history: { type: 'browser' },
  favicons: ['/favicon.svg'],
  define: { 'process.env.API_BASE': '' },
});
