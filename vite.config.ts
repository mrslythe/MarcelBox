import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'client',
  publicDir: 'public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        tv: resolve(import.meta.dirname, 'client/index.html'),
        play: resolve(import.meta.dirname, 'client/play/index.html'),
        soundcheck: resolve(import.meta.dirname, 'client/soundcheck/index.html'),
      },
    },
  },
  test: { root: '.', include: ['tests/unit/**/*.test.ts'] },
} as any);
