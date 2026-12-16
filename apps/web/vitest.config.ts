import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    exclude: ['.next/**', 'node_modules/**']
  },
  resolve: {
    alias: {
      'server-only': 'next/dist/compiled/server-only/index.js',
      '@': path.resolve(__dirname)
    }
  }
});
