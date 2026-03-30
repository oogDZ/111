import { Request, Response } from 'express';

export async function matchResult(_req: Request, res: Response): Promise<void> {
  // Реализуется в TASK-11
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Not implemented' } });
}
