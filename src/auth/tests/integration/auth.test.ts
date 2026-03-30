/**
 * Integration-тесты эндпоинтов register/login/logout/me.
 * Использует реальный Express app и реальную тестовую PostgreSQL.
 *
 * Покрывает: TC-39, TC-43, TC-44, TC-47, TC-48, TC-49, TC-58
 *
 * Зависимости: PostgreSQL на DATABASE_URL (по умолчанию порт 5433)
 * Запуск: docker compose -f platform/docker/docker-compose.test.yml up -d
 *         cd src/auth && npm test -- --testPathPattern="integration/auth"
 */

// DATABASE_URL должна быть установлена до импорта сервисов
const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://myapp:test@localhost:5433/myapp_auth';

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? 'test-internal-secret';

import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import app, { server } from '../../src/index';

// Отдельный клиент для setup/teardown — не зависит от мока
const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DATABASE_URL } },
});

// ─── Lifecycle ──────────────────────────────────────────────────────────────

beforeEach(async () => {
  // Очистить таблицы перед каждым тестом (CASCADE удаляет player_stats)
  await prisma.playerStats.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

// ─── Fixtures ───────────────────────────────────────────────────────────────

const VALID_REGISTER = { username: 'player1', password: 'secret123' };
const DUPLICATE_USERNAME = { username: 'player1', password: 'differentpass' };
const VALID_LOGIN = { username: 'player1', password: 'secret123' };

// ─── TC-39: успешная регистрация ─────────────────────────────────────────────

describe('TC-39: POST /api/v1/auth/register — успешная регистрация', () => {
  it('TC-39: register 201 + users и player_stats созданы транзакционно (нули)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(VALID_REGISTER);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      username: 'player1',
    });
    expect(typeof res.body.id).toBe('string');
    expect(res.body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );

    // Проверить через Prisma: users создан
    const user = await prisma.user.findUnique({ where: { username: 'player1' } });
    expect(user).not.toBeNull();
    expect(user?.id).toBe(res.body.id);

    // player_stats создан с нулевыми значениями (транзакционно)
    const stats = await prisma.playerStats.findUnique({
      where: { userId: res.body.id },
    });
    expect(stats).not.toBeNull();
    expect(stats?.kills).toBe(0);
    expect(stats?.deaths).toBe(0);
    expect(stats?.timePlayed).toBe(0);
  });
});

// ─── TC-43: дублирующийся username ───────────────────────────────────────────

describe('TC-43: POST /api/v1/auth/register — дублирующийся username', () => {
  it('TC-43: второй register с тем же username → 409 CONFLICT', async () => {
    // Первая регистрация
    await request(app)
      .post('/api/v1/auth/register')
      .send(VALID_REGISTER);

    // Повторная регистрация с тем же username
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send(DUPLICATE_USERNAME);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: { code: 'CONFLICT' },
    });

    // В users только одна запись с этим username
    const count = await prisma.user.count({ where: { username: 'player1' } });
    expect(count).toBe(1);
  });
});

// ─── TC-44: успешный вход и Set-Cookie ───────────────────────────────────────

describe('TC-44: POST /api/v1/auth/login — login 200 + Set-Cookie HttpOnly', () => {
  it('TC-44: login 200 + Set-Cookie token=JWT; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400', async () => {
    // Сначала зарегистрироваться
    await request(app)
      .post('/api/v1/auth/register')
      .send(VALID_REGISTER);

    // Вход
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send(VALID_LOGIN);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ username: 'player1' });
    expect(typeof res.body.id).toBe('string');

    // Set-Cookie присутствует
    const cookieHeader = res.headers['set-cookie'] as string[];
    expect(cookieHeader).toBeDefined();
    expect(Array.isArray(cookieHeader) ? cookieHeader.join(';') : cookieHeader).toMatch(/token=/);
    expect(Array.isArray(cookieHeader) ? cookieHeader.join(';') : cookieHeader).toMatch(/HttpOnly/i);
    expect(Array.isArray(cookieHeader) ? cookieHeader.join(';') : cookieHeader).toMatch(/SameSite=Strict/i);
    expect(Array.isArray(cookieHeader) ? cookieHeader.join(';') : cookieHeader).toMatch(/Path=\//);
    expect(Array.isArray(cookieHeader) ? cookieHeader.join(';') : cookieHeader).toMatch(/Max-Age=86400/);
  });
});

// ─── TC-47: bcrypt-хеш в БД ───────────────────────────────────────────────────

describe('TC-47: bcrypt-хеш в БД', () => {
  it('TC-47: password_hash в БД — bcrypt 60 символов, открытый пароль не возвращается', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send(VALID_REGISTER);

    const user = await prisma.user.findUnique({ where: { username: 'player1' } });
    expect(user).not.toBeNull();

    // Хеш 60 символов (bcrypt format $2a$10$...)
    expect(user?.passwordHash).toHaveLength(60);
    // Начинается с bcrypt-префикса
    expect(user?.passwordHash).toMatch(/^\$2[ab]\$/);
    // Открытый пароль не хранится
    expect(user?.passwordHash).not.toContain('secret123');
  });
});

// ─── TC-48: logout идемпотентен ───────────────────────────────────────────────

describe('TC-48: POST /api/v1/auth/logout — идемпотентен', () => {
  it('TC-48: logout → 200 + Set-Cookie Max-Age=0; повторный logout без cookie → 200', async () => {
    // Logout
    const res = await request(app)
      .post('/api/v1/auth/logout');

    expect(res.status).toBe(200);
    const cookieHeader = res.headers['set-cookie'] as string[];
    expect(
      Array.isArray(cookieHeader) ? cookieHeader.join(';') : cookieHeader,
    ).toMatch(/Max-Age=0/);

    // Повторный logout без cookie — 200 (идемпотентен)
    const res2 = await request(app)
      .post('/api/v1/auth/logout');

    expect(res2.status).toBe(200);
  });
});

// ─── TC-49: GET /api/v1/auth/me с валидным JWT ─────────────────────────────────

describe('TC-49: GET /api/v1/auth/me — профиль с валидным JWT cookie', () => {
  it('TC-49: /me с JWT cookie → 200 {id, username, stats: {kills, deaths, timePlayed}}', async () => {
    // Зарегистрироваться
    await request(app)
      .post('/api/v1/auth/register')
      .send(VALID_REGISTER);

    // Войти — получить cookie
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send(VALID_LOGIN);

    const cookieHeader = loginRes.headers['set-cookie'] as string[];
    expect(cookieHeader).toBeDefined();
    const cookie = Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader;

    // /me с cookie
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', cookie);

    expect(meRes.status).toBe(200);
    expect(meRes.body).toMatchObject({
      username: 'player1',
      stats: expect.objectContaining({
        kills: expect.any(Number),
        deaths: expect.any(Number),
        timePlayed: expect.any(Number),
      }),
    });
    expect(typeof meRes.body.id).toBe('string');
  });
});

// ─── TC-58: /me нулевая статистика после регистрации ─────────────────────────

describe('TC-58: GET /api/v1/auth/me — stats нули после регистрации', () => {
  it('TC-58: /me после register (нет матчей) → stats: {kills: 0, deaths: 0, timePlayed: 0}', async () => {
    // Зарегистрироваться
    await request(app)
      .post('/api/v1/auth/register')
      .send(VALID_REGISTER);

    // Войти
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send(VALID_LOGIN);

    const cookieHeader = loginRes.headers['set-cookie'] as string[];
    const cookie = Array.isArray(cookieHeader) ? cookieHeader[0] : cookieHeader;

    // /me → нулевая статистика
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', cookie);

    expect(meRes.status).toBe(200);
    expect(meRes.body.stats).toEqual({
      kills: 0,
      deaths: 0,
      timePlayed: 0,
    });
  });
});
