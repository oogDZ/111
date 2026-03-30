/**
 * Unit-тесты authService — валидация, bcrypt, JWT.
 * Prisma Client и bcryptjs мокируются, реальной БД не требуется.
 *
 * Покрывает: TC-40, TC-41, TC-42, TC-43, TC-45, TC-46, TC-47, TC-57
 */

import jwt from 'jsonwebtoken';

// ─── Моки до импорта модулей ─────────────────────────────────────────────────

const mockFindUnique = jest.fn();
const mockTransaction = jest.fn();

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    user: {
      findUnique: mockFindUnique,
    },
    playerStats: {
      create: jest.fn(),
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

import { registerUser, loginUser } from '../src/services/authService';
import { ValidationError, ConflictError, UnauthorizedError } from '../src/errors';

const JWT_SECRET = 'test-secret';

beforeEach(() => {
  jest.clearAllMocks();
  process.env.JWT_SECRET = JWT_SECRET;
});

afterEach(() => {
  delete process.env.JWT_SECRET;
});

// ─── registerUser — валидация ───────────────────────────────────────────────

describe('registerUser validation', () => {
  it('TC-40: username длиной 2 символа → ValidationError', async () => {
    await expect(registerUser('ab', 'password123')).rejects.toThrow(ValidationError);
  });

  it('TC-41: username с запрещёнными символами (user@name) → ValidationError', async () => {
    await expect(registerUser('user@name', 'password123')).rejects.toThrow(ValidationError);
  });

  it('TC-41: username с пробелом → ValidationError', async () => {
    await expect(registerUser('user name', 'password123')).rejects.toThrow(ValidationError);
  });

  it('TC-42: пароль длиной 5 символов → ValidationError', async () => {
    await expect(registerUser('validuser', '12345')).rejects.toThrow(ValidationError);
  });

  it('username длиной 1 символ → ValidationError', async () => {
    await expect(registerUser('a', 'password123')).rejects.toThrow(ValidationError);
  });

  it('username длиной 21 символ → ValidationError', async () => {
    await expect(registerUser('a'.repeat(21), 'password123')).rejects.toThrow(ValidationError);
  });

  it('ValidationError содержит код VALIDATION_ERROR и statusCode 422', async () => {
    const err = await registerUser('ab', 'password123').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).code).toBe('VALIDATION_ERROR');
    expect((err as ValidationError).statusCode).toBe(422);
  });
});

// ─── registerUser — уникальность ────────────────────────────────────────────

describe('registerUser uniqueness', () => {
  it('TC-43: занятый username → ConflictError', async () => {
    mockFindUnique.mockResolvedValue({ id: 'existing-id', username: 'player1' });

    await expect(registerUser('player1', 'password123')).rejects.toThrow(ConflictError);
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { username: 'player1' } });
  });

  it('ConflictError содержит код CONFLICT и statusCode 409', async () => {
    mockFindUnique.mockResolvedValue({ id: 'existing-id', username: 'player1' });

    const err = await registerUser('player1', 'password123').catch((e: unknown) => e);
    expect((err as ConflictError).code).toBe('CONFLICT');
    expect((err as ConflictError).statusCode).toBe(409);
  });
});

// ─── registerUser — bcrypt ───────────────────────────────────────────────────

describe('registerUser bcrypt', () => {
  it('TC-47: хеширует пароль с saltRounds=10, хеш 60 символов, открытый пароль не сохраняется', async () => {
    mockFindUnique.mockResolvedValue(null);

    // Имитировать реальный bcrypt-хеш (60 символов)
    const fakeHash = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
    mockBcryptHash.mockResolvedValue(fakeHash);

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

    // hash вызван с saltRounds=10
    expect(mockBcryptHash).toHaveBeenCalledWith(plainPassword, 10);
    // хеш 60 символов
    expect(capturedPasswordHash).toHaveLength(60);
    // открытый пароль не сохраняется
    expect(capturedPasswordHash).not.toBe(plainPassword);
  });
});

// ─── loginUser — user enumeration prevention ─────────────────────────────────

describe('loginUser user enumeration prevention', () => {
  it('TC-46: несуществующий username → UnauthorizedError', async () => {
    mockFindUnique.mockResolvedValue(null);

    await expect(loginUser('nonexistent', 'password123')).rejects.toThrow(UnauthorizedError);
  });

  it('TC-45: неверный пароль → UnauthorizedError', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'user-id',
      username: 'player1',
      passwordHash: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    });
    mockBcryptCompare.mockResolvedValue(false);

    await expect(loginUser('player1', 'wrongpassword')).rejects.toThrow(UnauthorizedError);
  });

  it('TC-45/46: UnauthorizedError для обоих случаев — один и тот же код и сообщение', async () => {
    mockFindUnique.mockResolvedValue(null);
    const err1 = await loginUser('nonexistent', 'pass').catch((e: unknown) => e);

    mockFindUnique.mockResolvedValue({
      id: 'user-id',
      username: 'player1',
      passwordHash: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    });
    mockBcryptCompare.mockResolvedValue(false);
    const err2 = await loginUser('player1', 'wrongpass').catch((e: unknown) => e);

    expect((err1 as UnauthorizedError).code).toBe('UNAUTHORIZED');
    expect((err2 as UnauthorizedError).code).toBe('UNAUTHORIZED');
    expect((err1 as UnauthorizedError).message).toBe((err2 as UnauthorizedError).message);
  });
});

// ─── loginUser — JWT ──────────────────────────────────────────────────────────

describe('loginUser JWT', () => {
  it('TC-57: JWT содержит claims {sub: userId, username} и срок действия 24h', async () => {
    mockFindUnique.mockResolvedValue({
      id: '550e8400-e29b-41d4-a716-446655440000',
      username: 'player1',
      passwordHash: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    });
    mockBcryptCompare.mockResolvedValue(true);

    const result = await loginUser('player1', 'secret123');

    expect(result.token).toBeDefined();

    const decoded = jwt.verify(result.token, JWT_SECRET) as jwt.JwtPayload;
    expect(decoded.sub).toBe('550e8400-e29b-41d4-a716-446655440000');
    expect(decoded.username).toBe('player1');

    // Срок действия ~24h: iat + 86400 = exp
    const expectedExp = (decoded.iat ?? 0) + 86400;
    expect(decoded.exp).toBe(expectedExp);
  });

  it('loginUser возвращает {id, username, token}', async () => {
    mockFindUnique.mockResolvedValue({
      id: 'user-id-123',
      username: 'player2',
      passwordHash: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
    });
    mockBcryptCompare.mockResolvedValue(true);

    const result = await loginUser('player2', 'anypass');

    expect(result.id).toBe('user-id-123');
    expect(result.username).toBe('player2');
    expect(typeof result.token).toBe('string');
  });
});
