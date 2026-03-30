import { defineConfig } from '@playwright/test';

/**
 * Playwright конфигурация для e2e тестов.
 * baseURL из GAME_CLIENT_URL (default http://localhost:5173)
 */
export default defineConfig({
  testDir: './specs',
  timeout: 30_000,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [
    ['html'],
    ['list'],
  ],
  use: {
    baseURL: process.env.GAME_CLIENT_URL ?? 'http://localhost:5173',
    trace: 'on-first-retry',
  },
});
