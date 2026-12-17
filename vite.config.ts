import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base: the demo works at https://<user>.github.io/<repo>/ and anywhere else.
  base: './',
  plugins: [react()],
  build: {
    outDir: 'demo-dist',
    target: 'es2022',
    cssTarget: ['chrome100', 'firefox100', 'safari15'],
    // The code editor is a separate, lazily loaded chunk.
    chunkSizeWarningLimit: 700,
  },
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    setupFiles: ['tests/setup.ts'],
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
