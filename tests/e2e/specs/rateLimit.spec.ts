import { test, expect } from '@playwright/test';

/**
 * TC-62: Integration rate limiting (STS-4, REQ-31, INT-2)
 *
 * Fixture: e2e_rate_limit
 * ip: "127.0.0.1", username: "e2e_player", wrongPassword: "badpass", attempts: 7
 */

const AUTH_URL = process.env.AUTH_URL ?? 'http://localhost:3001';

const NONEXISTENT_USER = 'nonexistent';
const WRONG_PASSWORD = 'badpass';
const RATE_LIMIT_ATTEMPTS = 6;

/**
 * Отправить один POST /login и вернуть статус и тело ответа.
 */
async function loginRaw(
  username: string,
  password: string,
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${AUTH_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = await response.json();
  return { status: response.status, body };
}

test.describe('TC-62: Integration rate limiting', () => {
  test('6 неудачных попыток входа → 401; 7-я → 429 RATE_LIMITED', async () => {
    // 6 запросов — каждый должен вернуть 401 (пользователь не существует)
    for (let i = 0; i < RATE_LIMIT_ATTEMPTS; i++) {
      const result = await loginRaw(NONEXISTENT_USER, WRONG_PASSWORD);
      expect(result.status).toBe(401);
    }

    // 7-й запрос — rate limit сработал
    const rateLimited = await loginRaw(NONEXISTENT_USER, WRONG_PASSWORD);
    expect(rateLimited.status).toBe(429);

    const body = rateLimited.body as { error?: { code?: string; message?: string } };
    expect(body).toHaveProperty('error');
    expect(body.error?.code).toBe('RATE_LIMITED');
    expect(body.error?.message).toBe('Too many login attempts, try again in 60s');
  });
});
