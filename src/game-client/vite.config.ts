import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@shared/game': resolve(__dirname, '../../shared/game.ts'),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://auth:3001',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://game-server:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
