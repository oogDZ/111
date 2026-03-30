import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient, Prisma } from '@prisma/client';
import { ValidationError, ConflictError, UnauthorizedError } from '../errors';

const prisma = new PrismaClient();

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const SALT_ROUNDS = 10;
const JWT_EXPIRES_IN = '24h';

/** Результат успешного входа. */
export interface LoginResult {
  id: string;
  username: string;
  token: string;
}

/** Результат успешной регистрации. */
export interface RegisterResult {
  id: string;
  username: string;
}

/**
 * Регистрация нового пользователя.
 * Валидирует данные, проверяет уникальность username, хэширует пароль,
 * создаёт users + player_stats в одной транзакции.
 *
 * @throws ValidationError — невалидный username или password
 * @throws ConflictError — username уже занят
 */
export async function registerUser(
  username: string,
  password: string,
): Promise<RegisterResult> {
  if (!USERNAME_REGEX.test(username)) {
    throw new ValidationError('Username must be 3-20 chars, [a-zA-Z0-9_]');
  }

  if (password.length < 6) {
    throw new ValidationError('Password must be at least 6 characters');
  }

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing !== null) {
    throw new ConflictError('Username already taken');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const user = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const created = await tx.user.create({
      data: { username, passwordHash },
    });

    await tx.playerStats.create({
      data: {
        userId: created.id,
        kills: 0,
        deaths: 0,
        timePlayed: 0,
      },
    });

    return created;
  });

  return { id: user.id, username: user.username };
}

/**
 * Вход пользователя по логину и паролю.
 * Единый ответ при неверных данных (защита от user enumeration).
 * Генерирует JWT с claims {sub, username} и сроком действия 24h.
 *
 * @throws UnauthorizedError — пользователь не найден или пароль неверен
 */
export async function loginUser(
  username: string,
  password: string,
): Promise<LoginResult> {
  const user = await prisma.user.findUnique({ where: { username } });
  if (user === null) {
    throw new UnauthorizedError('Invalid credentials');
  }

  const passwordMatch = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatch) {
    throw new UnauthorizedError('Invalid credentials');
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error('JWT_SECRET is not configured');
  }

  const token = jwt.sign(
    { sub: user.id, username: user.username },
    jwtSecret,
    { expiresIn: JWT_EXPIRES_IN },
  );

  return { id: user.id, username: user.username, token };
}

/**
 * Получение профиля пользователя с его статистикой.
 *
 * @throws Error — пользователь не найден (внутренняя ошибка: userId из валидного JWT)
 */
export async function getUserProfile(userId: string): Promise<{
  id: string;
  username: string;
  stats: { kills: number; deaths: number; timePlayed: number };
}> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { playerStats: true },
  });

  if (user === null || user.playerStats === null) {
    throw new Error(`User ${userId} not found`);
  }

  return {
    id: user.id,
    username: user.username,
    stats: {
      kills: user.playerStats.kills,
      deaths: user.playerStats.deaths,
      timePlayed: user.playerStats.timePlayed,
    },
  };
}
