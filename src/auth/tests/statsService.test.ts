/**
 * Unit-тесты statsService — recordMatchResult, getStats.
 * Prisma Client мокируется, реальной БД не требуется.
 *
 * Покрывает: TC-51 (атомарный increment), TC-53 (NotFoundError), TC-56 (параллельность)
 */

// Мок методов playerStats, доступных до импорта сервиса
const mockFindUnique = jest.fn();
const mockUpdate = jest.fn();

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    playerStats: {
      findUnique: mockFindUnique,
      update: mockUpdate,
    },
  })),
}));

import { recordMatchResult, getStats } from '../src/services/statsService';
import { NotFoundError } from '../src/errors';

beforeEach(() => {
  jest.clearAllMocks();
});

// ─── recordMatchResult ─────────────────────────────────────────────────────

describe('statsService.recordMatchResult', () => {
  it('TC-51: записывает результат матча и возвращает void при успехе', async () => {
    mockFindUnique.mockResolvedValueOnce({
      userId: 'user-1',
      kills: 10,
      deaths: 5,
      timePlayed: 600,
      updatedAt: new Date(),
    });
    mockUpdate.mockResolvedValueOnce({
      userId: 'user-1',
      kills: 15,
      deaths: 7,
      timePlayed: 900,
      updatedAt: new Date(),
    });

    await expect(
      recordMatchResult('user-1', 5, 2, 300),
    ).resolves.toBeUndefined();

    expect(mockUpdate).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      data: {
        kills: { increment: 5 },
        deaths: { increment: 2 },
        timePlayed: { increment: 300 },
        updatedAt: expect.any(Date),
      },
    });
  });

  it('TC-51: использует Prisma increment (не read-modify-write)', async () => {
    mockFindUnique.mockResolvedValueOnce({
      userId: 'user-1', kills: 0, deaths: 0, timePlayed: 0, updatedAt: new Date(),
    });
    mockUpdate.mockResolvedValueOnce({});

    await recordMatchResult('user-1', 3, 1, 120);

    // Убедиться, что вызывается increment, а не прямое присваивание
    const updateCall = mockUpdate.mock.calls[0][0] as {
      data: { kills: unknown; deaths: unknown; timePlayed: unknown };
    };
    expect(updateCall.data.kills).toEqual({ increment: 3 });
    expect(updateCall.data.deaths).toEqual({ increment: 1 });
    expect(updateCall.data.timePlayed).toEqual({ increment: 120 });
  });

  it('TC-53: бросает NotFoundError при несуществующем userId', async () => {
    mockFindUnique.mockResolvedValueOnce(null);

    await expect(
      recordMatchResult('non-existent-user', 5, 2, 300),
    ).rejects.toThrow(NotFoundError);
  });

  it('TC-53: NotFoundError содержит корректный code и message', async () => {
    mockFindUnique.mockResolvedValueOnce(null);

    await expect(
      recordMatchResult('non-existent-user', 5, 2, 300),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'User not found',
    });
  });

  it('TC-53: не вызывает update при отсутствии игрока', async () => {
    mockFindUnique.mockResolvedValueOnce(null);

    await expect(recordMatchResult('non-existent', 1, 0, 60)).rejects.toThrow();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('TC-56: параллельные вызовы для одного userId — оба успешны', async () => {
    const statsSnapshot = {
      userId: 'user-1', kills: 10, deaths: 5, timePlayed: 600, updatedAt: new Date(),
    };
    // Два параллельных вызова
    mockFindUnique
      .mockResolvedValueOnce(statsSnapshot)
      .mockResolvedValueOnce(statsSnapshot);
    mockUpdate
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    const [result1, result2] = await Promise.all([
      recordMatchResult('user-1', 5, 2, 300),
      recordMatchResult('user-1', 3, 1, 150),
    ]);

    expect(result1).toBeUndefined();
    expect(result2).toBeUndefined();
    expect(mockUpdate).toHaveBeenCalledTimes(2);
  });

  it('TC-56: каждый параллельный вызов использует корректный increment', async () => {
    const statsSnapshot = {
      userId: 'user-1', kills: 10, deaths: 5, timePlayed: 600, updatedAt: new Date(),
    };
    mockFindUnique
      .mockResolvedValueOnce(statsSnapshot)
      .mockResolvedValueOnce(statsSnapshot);
    mockUpdate
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    await Promise.all([
      recordMatchResult('user-1', 5, 2, 300),
      recordMatchResult('user-1', 3, 1, 150),
    ]);

    const calls = mockUpdate.mock.calls as Array<[{
      data: { kills: unknown; deaths: unknown; timePlayed: unknown };
    }]>;
    // Первый вызов — kills +5
    expect(calls[0][0].data.kills).toEqual({ increment: 5 });
    // Второй вызов — kills +3
    expect(calls[1][0].data.kills).toEqual({ increment: 3 });
  });
});

// ─── getStats ──────────────────────────────────────────────────────────────

describe('statsService.getStats', () => {
  it('возвращает статистику при существующем userId', async () => {
    mockFindUnique.mockResolvedValueOnce({
      userId: 'user-1',
      kills: 42,
      deaths: 15,
      timePlayed: 7200,
      updatedAt: new Date(),
    });

    const stats = await getStats('user-1');

    expect(stats).toEqual({ kills: 42, deaths: 15, timePlayed: 7200 });
  });

  it('бросает NotFoundError при несуществующем userId', async () => {
    mockFindUnique.mockResolvedValueOnce(null);

    await expect(getStats('non-existent')).rejects.toThrow(NotFoundError);
  });
});
