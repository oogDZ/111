import { test, expect } from '@playwright/test';
import { registerUser, loginUser, getMe } from '../helpers/authHelper';

/**
 * TC-60: E2E регистрация и вход (STS-2, REQ-16, REQ-14, INT-2)
 *
 * Fixture: e2e_register_login
 * username: "e2e_player", password: "e2etest123"
 */

const USERNAME = 'e2e_player';
const PASSWORD = 'e2etest123';

test.describe('TC-60: E2E регистрация и вход', () => {
  test('POST /register → 201 с {id, username}', async () => {
    const result = await registerUser(USERNAME, PASSWORD);
    expect(result).toHaveProperty('id');
    expect(result).toHaveProperty('username', USERNAME);
    expect(typeof result.id).toBe('string');
    expect(result.id.length).toBeGreaterThan(0);
  });

  test('POST /login → 200 + Set-Cookie с JWT HttpOnly', async () => {
    // Убедиться, что пользователь зарегистрирован (предусловие)
    await registerUser(USERNAME, PASSWORD).catch(() => {
      // Игнорируем если пользователь уже существует
    });

    const { cookie, statusCode } = await loginUser(USERNAME, PASSWORD);
    expect(statusCode).toBe(200);
    expect(cookie).toMatch(/token=/);
    expect(cookie.toLowerCase()).toContain('httponly');
  });

  test('GET /me → 200 с профилем и нулевой статистикой', async () => {
    // Регистрация с уникальным именем для изоляции
    const uniqueUsername = `${USERNAME}_me_${Date.now()}`;
    await registerUser(uniqueUsername, PASSWORD);
    const { cookie, statusCode: loginStatus } = await loginUser(uniqueUsername, PASSWORD);
    expect(loginStatus).toBe(200);

    const profile = await getMe(cookie);
    expect(profile).toHaveProperty('id');
    expect(profile).toHaveProperty('username', uniqueUsername);
    expect(profile.stats.kills).toBe(0);
    expect(profile.stats.deaths).toBe(0);
    expect(profile.stats.timePlayed).toBe(0);
  });
});
