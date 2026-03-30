/**
 * Integration-тесты rate limiting (TC-54, TC-55).
 *
 * Используют реальный Express app с подключёнными маршрутами и middleware.
 * authService мокируется — реальная БД не требуется.
 *
 * TC-54: 6 POST /api/v1/auth/login с неверными credentials → 401;
 *        7-й запрос → 429 RATE_LIMITED.
 * TC-55: 6 POST /api/v1/auth/register → 422/любой не-429;
 *        7-й запрос → 429 RATE_LIMITED.
 */

// Мок authService до импорта app, чтобы избежать реального подключения к БД.
// Используем реальные классы ошибок, чтобы authController корректно возвращал
// статусы 401/422 (через instanceof-проверки в контроллере).
jest.mock('../../src/services/authService', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { ValidationError, UnauthorizedError } = require('../../src/errors');
  return {
    registerUser: jest.fn().mockRejectedValue(
      new ValidationError('Username must be 3-20 chars, [a-zA-Z0-9_]'),
    ),
    loginUser: jest.fn().mockRejectedValue(
      new UnauthorizedError('Invalid credentials'),
    ),
    getUserProfile: jest.fn().mockResolvedValue(null),
  };
});

// Мок statsService для внутренних маршрутов
jest.mock('../../src/services/statsService', () => ({
  recordMatchResult: jest.fn().mockResolvedValue(undefined),
  getStats: jest.fn(),
}));

import request from 'supertest';
import app, { server } from '../../src/index';
import { loginLimiter, registerLimiter } from '../../src/middleware/rateLimiter';

// Типичные IP, используемые supertest (IPv4 и IPv4-mapped IPv6)
const TEST_IPS = ['::ffff:127.0.0.1', '127.0.0.1', '::1'];

async function resetLimiters(): Promise<void> {
  for (const ip of TEST_IPS) {
    await loginLimiter.delete(ip);
    await registerLimiter.delete(ip);
  }
}

beforeEach(async () => {
  await resetLimiters();
});

afterAll((done) => {
  server.close(done);
});

// fixture: rate_limit_burst — неверные credentials для login
const INVALID_LOGIN = { username: 'nonexistent', password: 'wrongpass' };

// fixture: rate_limit_burst_register — данные для register (будут отклонены authService mock)
const INVALID_REGISTER = { username: 'x', password: 'y' };

// ─── TC-54: rate limiting для POST /api/v1/auth/login ────────────────────────

describe('TC-54: rate limiting на POST /api/v1/auth/login', () => {
  it('первые 6 запросов возвращают 401 (неверные credentials), 7-й — 429 RATE_LIMITED', async () => {
    // 6 запросов — все проходят через rate limiter, authService бросает UnauthorizedError
    for (let i = 0; i < 6; i++) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send(INVALID_LOGIN);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }

    // 7-й запрос — rate limiter блокирует, не доходит до authService
    const blockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send(INVALID_LOGIN);
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.error.code).toBe('RATE_LIMITED');
    expect(blockedRes.body.error.message).toBe('Too many login attempts, try again in 60s');
  });
});

// ─── TC-55: rate limiting для POST /api/v1/auth/register ─────────────────────

describe('TC-55: rate limiting на POST /api/v1/auth/register', () => {
  it('первые 6 запросов не возвращают 429, 7-й — 429 RATE_LIMITED', async () => {
    // 6 запросов — проходят через rate limiter (authService бросает ValidationError → 422)
    for (let i = 0; i < 6; i++) {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send(INVALID_REGISTER);
      expect(res.status).not.toBe(429);
    }

    // 7-й запрос — rate limiter блокирует
    const blockedRes = await request(app)
      .post('/api/v1/auth/register')
      .send(INVALID_REGISTER);
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.error.code).toBe('RATE_LIMITED');
  });
});

// ─── TC-54 + TC-55: счётчики login и register независимы ────────────────────

describe('rate limiter: счётчики login и register независимы', () => {
  it('исчерпание login-лимита не влияет на register-лимит', async () => {
    // Исчерпать login-лимит
    for (let i = 0; i < 6; i++) {
      await request(app).post('/api/v1/auth/login').send(INVALID_LOGIN);
    }
    const loginBlocked = await request(app)
      .post('/api/v1/auth/login')
      .send(INVALID_LOGIN);
    expect(loginBlocked.status).toBe(429);

    // Register-лимит не исчерпан — запрос проходит
    const registerOk = await request(app)
      .post('/api/v1/auth/register')
      .send(INVALID_REGISTER);
    expect(registerOk.status).not.toBe(429);
  });
});

// ─── Сброс между тест-прогонами (15.3) ──────────────────────────────────────

describe('сброс rate limiter между тестами (15.3)', () => {
  it('после сброса счётчика первый запрос снова проходит', async () => {
    // Исчерпать лимит login
    for (let i = 0; i < 6; i++) {
      await request(app).post('/api/v1/auth/login').send(INVALID_LOGIN);
    }
    const blocked = await request(app)
      .post('/api/v1/auth/login')
      .send(INVALID_LOGIN);
    expect(blocked.status).toBe(429);

    // Сбросить счётчики (имитация начала нового теста)
    await resetLimiters();

    // Теперь первый запрос снова проходит
    const allowed = await request(app)
      .post('/api/v1/auth/login')
      .send(INVALID_LOGIN);
    expect(allowed.status).toBe(401);
  });
});
