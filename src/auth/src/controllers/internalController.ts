import { Request, Response } from 'express';
import { recordMatchResult } from '../services/statsService';
import { NotFoundError } from '../errors';

/**
 * POST /internal/match-result
 * Записывает результаты матча для игрока (вызывается только game-server).
 * Auth: X-Internal-Secret проверяется middleware internalAuth перед вызовом.
 */
export async function matchResult(req: Request, res: Response): Promise<void> {
  const { userId, kills, deaths, timePlayed } = req.body as {
    userId: string;
    kills: number;
    deaths: number;
    timePlayed: number;
  };

  try {
    await recordMatchResult(userId, kills, deaths, timePlayed);
    res.status(200).json({ success: true });
  } catch (err) {
    if (err instanceof NotFoundError) {
      res.status(404).json({
        error: { code: err.code, message: err.message },
      });
      return;
    }
    throw err;
  }
}
