import { PrismaClient } from '@prisma/client';
import { NotFoundError } from '../errors';

const prisma = new PrismaClient();

/** Результат запроса статистики игрока. */
export interface PlayerStatsResult {
  kills: number;
  deaths: number;
  timePlayed: number;
}

/**
 * Атомарное накопление результатов матча для игрока.
 * Использует Prisma increment — исключает race condition при параллельных вызовах (TC-56).
 *
 * @throws NotFoundError — запись player_stats для userId не найдена (TC-53)
 */
export async function recordMatchResult(
  userId: string,
  kills: number,
  deaths: number,
  timePlayed: number,
): Promise<void> {
  const existing = await prisma.playerStats.findUnique({
    where: { userId },
  });

  if (existing === null) {
    throw new NotFoundError('User not found');
  }

  await prisma.playerStats.update({
    where: { userId },
    data: {
      kills: { increment: kills },
      deaths: { increment: deaths },
      timePlayed: { increment: timePlayed },
      updatedAt: new Date(),
    },
  });
}

/**
 * Получение статистики игрока по userId.
 *
 * @throws NotFoundError — запись player_stats для userId не найдена
 */
export async function getStats(userId: string): Promise<PlayerStatsResult> {
  const stats = await prisma.playerStats.findUnique({
    where: { userId },
  });

  if (stats === null) {
    throw new NotFoundError('User not found');
  }

  return {
    kills: stats.kills,
    deaths: stats.deaths,
    timePlayed: stats.timePlayed,
  };
}


