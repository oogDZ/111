import { Request, Response } from 'express';

export async function register(req: Request, res: Response): Promise<void> {
  // Реализуется в TASK-10
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Not implemented' } });
}

export async function login(req: Request, res: Response): Promise<void> {
  // Реализуется в TASK-10
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Not implemented' } });
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie('token');
  res.status(200).json({ success: true });
}

export async function me(req: Request, res: Response): Promise<void> {
  // Реализуется в TASK-10
  res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Not implemented' } });
}
