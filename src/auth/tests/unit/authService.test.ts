/**
 * Unit-тесты authService, statsService и middleware.
 * Prisma Client и bcryptjs мокируются, реальной БД не требуется.
 *
 * Покрывает: TC-40, TC-41, TC-42, TC-45, TC-46, TC-47, TC-50, TC-52, TC-53, TC-57
 */

import request from 'supertest';
import express, { Application } from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';

// ─── Моки до импорта модулей ─────────────────────────────────────────────────

const mockUserFindUnique = jest.fn();
const mockUserCreate = jest.fn();
const mockPlayerStatsCreate = jest.fn();
const mockPlayerStatsFindUnique = jest.fn();
const mockPlayerStatsUpdate = jest.fn();
const mockTransaction = jest.fn();

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    user: {
      findUnique: mockUserFindUnique,
      create: mockUserCreate,
    },
    playerStats: {
      create: mockPlayerStatsCreate,
      findUnique: mockPlayerStatsFindUnique,
      update: mockPlayerStatsUpdate,
    },
    $transaction: mockTransaction,
  })),
}));

// bcryptjs мок: hash и compare управляются тестами
const mockBcryptHash = jest.fn();
const mockBcryptCompare = jest.fn();

jest.mock('bcryptjs', () => ({
  hash: (...args: unknown[]) => mockBcryptHash(...args),
  compare: (...args: unknown[]) => mockBcryptCompare(...args),
}));

import { registerUser, loginUser } from '../../src/services/authService';
import { recordMatchResult } from '../../src/services/statsService';
import { ValidationError, ConflictError, UnauthorizedError, NotFoundError } from '../../src/errors';
import { jwtAuth } from '../../src/middleware/jwtAuth';
import { internalAuth } from '../../src/middleware/internalAuth';

const JWT_SECRET = 'test-secret';
const INTERNAL_SECRET = 'test-internal-secret';

// Реалистичный bcrypt-хеш 60 символов
const BCRYPT_HASH_60 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

beforeEach(() => {
  jest.clearAllMocks();
  process.env.JWT_SECRET = JWT_SECRET;
  process.env.INTERNAL_SECRET = INTERNAL_SECRET;
});

afterEach(() => {
  delete process.env.JWT_SECRET;
  delete process.env.INTERNAL_SECRET;
});

// ─── TC-40, TC-41, TC-42: registerUser — ValidationError при невалидных данных ─

describe('TC-40, TC-41, TC-42: registerUser — валидация входных данных', () => {
  it('TC-40: username длиной 2 символа → ValidationError', async () => {
    await expect(registerUser('ab', 'secret123')).rejects.toThrow(ValidationError);
  });

  it('TC-41: username с запрещёнными символами (user@name) → ValidationError', async () => {
    await expect(registerUser('user@name', 'secret123')).rejects.toThrow(ValidationError);
  });

  it('TC-41: username с пробелом → ValidationError', async () => {
    await expect(registerUser('user name', 'secret123')).rejects.toThrow(ValidationError);
  });

  it('TC-42: пароль длиной 5 символов → ValidationError', async () => {
    await expect(registerUser('validuser', 'abc12')).rejects.toThrow(ValidationError);
  });

  it('TC-40..TC-42: ValidationError содержит код VALIDATION_ERROR и statusCode 422', async () => {
    const err = await registerUser('ab', 'secret123').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).code).toBe('VALIDATION_ERROR');
    expect((err as ValidationError).statusCode).toBe(422);
  });
});

// ─── TC-47: registerUser — bcrypt-хеш 60 символов, открытый пароль не передаётся ─

describe('TC-47: registerUser — bcrypt-хеш и безопасность хранения пароля', () => {
  it('TC-47: хеш передан в Prisma с длиной 60 символов, открытый пароль отсутствует', async () => {
    mockUserFindUnique.mockResolvedValue(null);
    mockBcryptHash.mockResolvedValue(BCRYPT_HASH_60);

    let capturedPasswordHash: string | undefined;

    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => {
      const fakeTx = {
        user: {
          create: jest.fn().mockImplementation(
            ({ data }: { data: { username: string; passwordHash: string } }) => {
              capturedPasswordHash = data.passwordHash;
              return Promise.resolve({ id: 'new-id', username: data.username });
            },
          ),
        },
        playerStats: {
          create: jest.fn().mockResolvedValue({}),
        },
      };
      return callback(fakeTx);
    });

    const plainPassword = 'secret123';
    await registerUser('newplayer', plainPassword);

    // bcrypt.hash вызван с saltRounds=10
    expect(mockBcryptHash).toHaveBeenCalledWith(plainPassword, 10);
    // хеш передан с длиной 60 символов
    expect(capturedPasswordHash).toHaveLength(60);
    // открытый пароль не передан в Prisma
    expect(capturedPasswordHash).not.toBe(plainPassword);
    expect(capturedPasswordHash).not.toContain(plainPassword);
  });
});

// ─── TC-45, TC-46: loginUser — user enumeration prevention ────────────────────

describe('TC-45, TC-46: loginUser — идентичный ответ при неверных credentials', () => {
  it('TC-45: loginUser с существующим пользователем и неверным паролем → UnauthorizedError', async () => {
    mockUserFindUnique.mockResolvedValue({
      id: 'user-id',
      username: 'existinguser',
      passwordHash: BCRYPT_HASH_60,
    });
    mockBcryptCompare.mockResolvedValue(false);

    await expect(loginUser('existinguser', 'wrongpassword')).rejects.toThrow(UnauthorizedError);
  });

  it('TC-46: loginUser с несуществующим username → UnauthorizedError', async () => {
    mockUserFindUnique.mockResolvedValue(null);

    await expect(loginUser('nonexistent', 'anypassword')).rejects.toThrow(UnauthorizedError);
  });

  it('TC-45/46: ответ идентичен при обоих случаях (user enumeration prevention)', async () => {
    // Случай 1: несуществующий пользователь (TC-46)
    mockUserFindUnique.mockResolvedValueOnce(null);
    const err46 = await loginUser('nonexistent', 'pass').catch((e: unknown) => e);

    // Случай 2: неверный пароль (TC-45)
    mockUserFindUnique.mockResolvedValueOnce({
      id: 'user-id',
      username: 'player1',
      passwordHash: BCRYPT_HASH_60,
    });
    mockBcryptCompare.mockResolvedValueOnce(false);
    const err45 = await loginUser('player1', 'wrongpass').catch((e: unknown) => e);

    // Оба кода и сообщения одинаковы
    expect((err46 as UnauthorizedError).code).toBe('UNAUTHORIZED');
    expect((err45 as UnauthorizedError).code).toBe('UNAUTHORIZED');
    expect((err46 as UnauthorizedError).message).toBe((err45 as UnauthorizedError).message);
  });
});

// ─── TC-57: loginUser — JWT claims и срок действия ─────────────────────────────

describe('TC-57: loginUser — JWT claims {sub, username} и срок действия 24h', () => {
  it('TC-57: JWT содержит claims {sub: userId, username} и срок действия 24h', async () => {
    const userId = '550e8400-e29b-41d4-a716-446655440000';
    mockUserFindUnique.mockResolvedValue({
      id: userId,
      username: 'player1',
      passwordHash: BCRYPT_HASH_60,
    });
    mockBcryptCompare.mockResolvedValue(true);

    const result = await loginUser('player1', 'secret123');

    expect(result.token).toBeDefined();

    const decoded = jwt.verify(result.token, JWT_SECRET) as jwt.JwtPayload;
    expect(decoded.sub).toBe(userId);
    expect(decoded.username).toBe('player1');

    // Срок действия 24h: exp = iat + 86400
    const expectedExp = (decoded.iat ?? 0) + 86400;
    expect(decoded.exp).toBe(expectedExp);
  });

  it('TC-57: истёкший токен не принимается jwtAuth middleware → 401', async () => {
    // Создать токен с истёкшим сроком
    const expiredToken = jwt.sign(
      { sub: 'user-id', username: 'player1' },
      JWT_SECRET,
      { expiresIn: -1 },
    );

    const app = express();
    app.use(cookieParser());
    app.get('/protected', jwtAuth, (_req, res) => {
      res.json({ ok: true });
    });

    const res = await request(app)
      .get('/protected')
      .set('Cookie', `token=${expiredToken}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

// ─── TC-50: jwtAuth middleware ─────────────────────────────────────────────────

describe('TC-50: jwtAuth middleware', () => {
  let app: Application;

  beforeEach(() => {
    app = express();
    app.use(cookieParser());
    app.get('/protected', jwtAuth, (_req, res) => {
      res.json({ user: _req.user });
    });
  });

  it('TC-50: jwtAuth без cookie → 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/protected');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('TC-50: jwtAuth с невалидным JWT в cookie → 401 UNAUTHORIZED', async () => {
    const res = await request(app)
      .get('/protected')
      .set('Cookie', 'token=invalid.jwt.token');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('TC-50: jwtAuth с валидным JWT → 200 и req.user установлен', async () => {
    const token = jwt.sign({ sub: 'user-123', username: 'player1' }, JWT_SECRET);
    const res = await request(app)
      .get('/protected')
      .set('Cookie', `token=${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 'user-123', username: 'player1' });
  });
});

// ─── TC-52: internalAuth middleware ──────────────────────────────────────────

describe('TC-52: internalAuth middleware', () => {
  let app: Application;

  beforeEach(() => {
    app = express();
    app.post('/internal/test', internalAuth, (_req, res) => {
      res.json({ ok: true });
    });
  });

  it('TC-52: internalAuth без X-Internal-Secret → 401 UNAUTHORIZED', async () => {
    const res = await request(app).post('/internal/test');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('TC-52: internalAuth с неверным X-Internal-Secret → 401 UNAUTHORIZED', async () => {
    const res = await request(app)
      .post('/internal/test')
      .set('X-Internal-Secret', 'wrong-secret');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('TC-52: internalAuth с корректным X-Internal-Secret → 200', async () => {
    const res = await request(app)
      .post('/internal/test')
      .set('X-Internal-Secret', INTERNAL_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});

// ─── TC-53: statsService.recordMatchResult — NotFoundError ────────────────────

describe('TC-53: statsService.recordMatchResult — несуществующий userId', () => {
  it('TC-53: recordMatchResult с несуществующим userId → NotFoundError', async () => {
    mockPlayerStatsFindUnique.mockResolvedValue(null);

    await expect(
      recordMatchResult('00000000-0000-0000-0000-000000000000', 5, 2, 300),
    ).rejects.toThrow(NotFoundError);
  });

  it('TC-53: NotFoundError содержит код NOT_FOUND и statusCode 404', async () => {
    mockPlayerStatsFindUnique.mockResolvedValue(null);

    const err = await recordMatchResult(
      '00000000-0000-0000-0000-000000000000', 5, 2, 300,
    ).catch((e: unknown) => e);

    expect((err as NotFoundError).code).toBe('NOT_FOUND');
    expect((err as NotFoundError).statusCode).toBe(404);
  });
});
