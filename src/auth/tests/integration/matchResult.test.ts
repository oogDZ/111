/**
 * Integration-тесты POST /internal/match-result.
 * Использует реальный Express app и реальную тестовую PostgreSQL.
 *
 * Покрывает: TC-51, TC-52, TC-53, TC-56
 *
 * Зависимости: PostgreSQL на DATABASE_URL (по умолчанию порт 5433)
 * Запуск: docker compose -f platform/docker/docker-compose.test.yml up -d
 *         cd src/auth && npm test -- --testPathPattern="integration/matchResult"
 */

// DATABASE_URL должна быть установлена до импорта сервисов
const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://myapp:test@localhost:5433/myapp_auth';

process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? 'test-internal-secret';

const CORRECT_INTERNAL_SECRET = process.env.INTERNAL_SECRET;

import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { registerUser } from '../../src/services/authService';
import app, { server } from '../../src/index';

// Отдельный клиент для setup/teardown
const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DATABASE_URL } },
});

let testUserId: string;

// ─── Lifecycle ──────────────────────────────────────────────────────────────

beforeEach(async () => {
  // Очистить таблицы
  await prisma.playerStats.deleteMany();
  await prisma.user.deleteMany();

  // Создать тестового пользователя через registerUser
  const result = await registerUser('testuser', 'pass123456');
  testUserId = result.id;
});

afterAll(async () => {
  await prisma.$disconnect();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

// ─── Fixtures ───────────────────────────────────────────────────────────────

function matchResultPayload(userId: string) {
  return { userId, kills: 5, deaths: 2, timePlayed: 300 };
}

const UNKNOWN_USER_ID = '00000000-0000-0000-0000-000000000000';

// ─── TC-51: корректная запись match-result ────────────────────────────────────

describe('TC-51: POST /internal/match-result — корректная запись', () => {
  it('TC-51: match-result 200 + player_stats обновлены (kills += 5, deaths += 2, time_played += 300)', async () => {
    const res = await request(app)
      .post('/internal/match-result')
      .set('X-Internal-Secret', CORRECT_INTERNAL_SECRET)
      .send(matchResultPayload(testUserId));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });

    // Проверить через Prisma: статистика обновлена
    const stats = await prisma.playerStats.findUnique({ where: { userId: testUserId } });
    expect(stats).not.toBeNull();
    expect(stats?.kills).toBe(5);
    expect(stats?.deaths).toBe(2);
    expect(stats?.timePlayed).toBe(300);
  });
});

// ─── TC-52: неверный X-Internal-Secret ───────────────────────────────────────

describe('TC-52: POST /internal/match-result — неверный X-Internal-Secret', () => {
  it('TC-52: неверный secret → 401, статистика не изменяется', async () => {
    const res = await request(app)
      .post('/internal/match-result')
      .set('X-Internal-Secret', 'wrong-secret')
      .send(matchResultPayload(testUserId));

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({
      error: { code: 'UNAUTHORIZED' },
    });

    // Проверить: статистика осталась нулевой (запрос отклонён)
    const stats = await prisma.playerStats.findUnique({ where: { userId: testUserId } });
    expect(stats?.kills).toBe(0);
    expect(stats?.deaths).toBe(0);
    expect(stats?.timePlayed).toBe(0);
  });

  it('TC-52: отсутствующий secret → 401', async () => {
    const res = await request(app)
      .post('/internal/match-result')
      .send(matchResultPayload(testUserId));

    expect(res.status).toBe(401);
  });
});

// ─── TC-53: несуществующий userId ─────────────────────────────────────────────

describe('TC-53: POST /internal/match-result — несуществующий userId', () => {
  it('TC-53: unknown userId → 404 NOT_FOUND', async () => {
    const res = await request(app)
      .post('/internal/match-result')
      .set('X-Internal-Secret', CORRECT_INTERNAL_SECRET)
      .send(matchResultPayload(UNKNOWN_USER_ID));

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      error: { code: 'NOT_FOUND' },
    });
  });
});

// ─── TC-56: параллельные запросы без race condition ──────────────────────────

describe('TC-56: параллельные запросы — атомарный increment без race condition', () => {
  it('TC-56: два параллельных match-result → оба успешны, итого kills=5, deaths=2, time_played=250', async () => {
    const payload1 = { userId: testUserId, kills: 3, deaths: 1, timePlayed: 150 };
    const payload2 = { userId: testUserId, kills: 2, deaths: 1, timePlayed: 100 };

    // Отправить оба запроса параллельно
    const [res1, res2] = await Promise.all([
      request(app)
        .post('/internal/match-result')
        .set('X-Internal-Secret', CORRECT_INTERNAL_SECRET)
        .send(payload1),
      request(app)
        .post('/internal/match-result')
        .set('X-Internal-Secret', CORRECT_INTERNAL_SECRET)
        .send(payload2),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    // Итоговая статистика = сумма обоих (Prisma increment гарантирует отсутствие race condition)
    const stats = await prisma.playerStats.findUnique({ where: { userId: testUserId } });
    expect(stats).not.toBeNull();
    expect(stats?.kills).toBe(5);    // 3 + 2
    expect(stats?.deaths).toBe(2);   // 1 + 1
    expect(stats?.timePlayed).toBe(250); // 150 + 100
  });
});
