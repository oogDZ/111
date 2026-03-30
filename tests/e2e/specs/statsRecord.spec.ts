import { test, expect } from '@playwright/test';
import { registerUser, loginUser, getMe } from '../helpers/authHelper';
import { connectAuthorized, waitForEvent } from '../helpers/socketHelper';

/**
 * TC-66: Integration-тест записи статистики (STS-8, REQ-15, INT-3)
 *
 * Fixture: e2e_stats_record
 * username: "stats_user", password: "statspass1"
 * kills: 5, deaths: 2, playDurationMs: 300000
 *
 * Сценарий: регистрация → логин → Socket.IO с JWT →
 * POST /internal/match-result → GET /me: kills=5, deaths=2, timePlayed=300
 */

const AUTH_URL = process.env['AUTH_URL'] ?? 'http://localhost:3001';
const INTERNAL_SECRET = process.env['INTERNAL_SECRET'] ?? 'test_internal_secret';

/** Fixture данные */
const STATS_USERNAME = `stats_user_${Date.now()}`;
const STATS_PASSWORD = 'statspass1';
const MATCH_KILLS = 5;
const MATCH_DEATHS = 2;
const MATCH_TIME_PLAYED = 300;

test.describe('TC-66: Integration-тест записи статистики', () => {
  test('регистрация и логин с JWT cookie успешны', async () => {
    const user = await registerUser(STATS_USERNAME, STATS_PASSWORD);
    expect(user).toHaveProperty('id');
    expect(user).toHaveProperty('username', STATS_USERNAME);

    const { cookie, statusCode } = await loginUser(STATS_USERNAME, STATS_PASSWORD);
    expect(statusCode).toBe(200);
    expect(cookie).toMatch(/token=/);
  });

  test('Socket.IO подключение с JWT cookie успешно', async () => {
    const uniqueUsername = `stats_socket_${Date.now()}`;
    await registerUser(uniqueUsername, STATS_PASSWORD);
    const { cookie } = await loginUser(uniqueUsername, STATS_PASSWORD);

    const socket = connectAuthorized(cookie);
    try {
      const gameState = await waitForEvent(socket, 'gameState', 3_000);
      expect(gameState).not.toBeNull();
    } finally {
      socket.disconnect();
    }
  });

  test(
    'POST /internal/match-result → 200 {success: true}; GET /me → stats обновлена',
    async () => {
      // Шаг 1: регистрация
      const uniqueUsername = `stats_full_${Date.now()}`;
      const user = await registerUser(uniqueUsername, STATS_PASSWORD);
      expect(user).toHaveProperty('id');
      const userId = user.id;

      // Шаг 2: логин
      const { cookie, statusCode } = await loginUser(uniqueUsername, STATS_PASSWORD);
      expect(statusCode).toBe(200);

      // Шаг 3: Socket.IO с JWT (подтвердить авторизованное подключение)
      const socket = connectAuthorized(cookie);
      try {
        await waitForEvent(socket, 'gameState', 3_000);
      } finally {
        socket.disconnect();
      }

      // Шаг 4: прямой вызов POST /internal/match-result с X-Internal-Secret
      const matchResultResponse = await fetch(
        `${AUTH_URL}/internal/match-result`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Internal-Secret': INTERNAL_SECRET,
          },
          body: JSON.stringify({
            userId,
            kills: MATCH_KILLS,
            deaths: MATCH_DEATHS,
            timePlayed: MATCH_TIME_PLAYED,
          }),
        },
      );

      expect(matchResultResponse.status).toBe(200);

      const matchResultBody = await matchResultResponse.json() as { success: boolean };
      expect(matchResultBody.success).toBe(true);

      // Шаг 5: GET /api/v1/auth/me — проверить обновлённую статистику
      const profile = await getMe(cookie);

      expect(profile.stats.kills).toBe(MATCH_KILLS);
      expect(profile.stats.deaths).toBe(MATCH_DEATHS);
      expect(profile.stats.timePlayed).toBe(MATCH_TIME_PLAYED);
    },
  );
});
