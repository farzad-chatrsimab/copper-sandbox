/// <reference types="vitest/config" />
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// GitHub Pages serves the site from https://<user>.github.io/copper-sandbox/,
// so every asset URL must be prefixed with the repository name.
export default defineConfig({
  base: '/copper-sandbox/',
  plugins: [svelte()],
  // Port 5174 keeps the dev server clear of Silicon Sandbox, the sister app, on 5173.
  server: {
    port: 5174,
    strictPort: true,
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/engine/**/*.ts'],
      reporter: ['text', 'html'],
    },
  },
});
