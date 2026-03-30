import { test, expect } from '@playwright/test';

/**
 * TC-61: E2E дублирующийся username (STS-3, REQ-23, INT-2)
 *
 * Fixture: e2e_duplicate_username
 * username: "taken_user", password: "pass123", secondPassword: "other456"
 */

const AUTH_URL = process.env.AUTH_URL ?? 'http://localhost:3001';

const USERNAME = 'taken_user';
const FIRST_PASSWORD = 'pass123';
const SECOND_PASSWORD = 'other456';

/**
 * Отправить POST /register с возвратом сырого статуса и тела ответа.
 */
async function registerRaw(
  username: string,
  password: string,
): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${AUTH_URL}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = await response.json();
  return { status: response.status, body };
}

test.describe('TC-61: E2E дублирующийся username', () => {
  test('первая регистрация → 201, повторная с тем же username → 409 CONFLICT', async () => {
    const first = await registerRaw(USERNAME, FIRST_PASSWORD);
    expect(first.status).toBe(201);

    const second = await registerRaw(USERNAME, SECOND_PASSWORD);
    expect(second.status).toBe(409);

    const secondBody = second.body as { error?: { code?: string; message?: string } };
    expect(secondBody).toHaveProperty('error');
    expect(secondBody.error?.code).toBe('CONFLICT');
  });

  test('после двух попыток вход работает только с первым паролем', async () => {
    // Убедиться, что пользователь существует (может быть уже создан предыдущим тестом)
    await registerRaw(USERNAME, FIRST_PASSWORD).catch(() => {});

    const loginFirst = await fetch(`${AUTH_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: USERNAME, password: FIRST_PASSWORD }),
    });
    expect(loginFirst.status).toBe(200);

    const loginSecond = await fetch(`${AUTH_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: USERNAME, password: SECOND_PASSWORD }),
    });
    // Второй пароль не должен работать — в БД сохранён только первый
    expect(loginSecond.status).toBe(401);
  });
});
