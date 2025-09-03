import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html']
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@happetrade/shared-utils': path.resolve(__dirname, '../../packages/shared-utils/src'),
      '@happetrade/shared-schemas': path.resolve(__dirname, '../../packages/shared-schemas/src'),
      '@happetrade/core-policy': path.resolve(__dirname, '../../packages/core-policy/src')
    }
  }
});