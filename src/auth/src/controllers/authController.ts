import { Request, Response } from 'express';
import { registerUser, loginUser, getUserProfile } from '../services/authService';
import { ValidationError, ConflictError, UnauthorizedError } from '../errors';

const COOKIE_MAX_AGE = 86400;

export async function register(req: Request, res: Response): Promise<void> {
  const { username, password } = req.body as { username?: string; password?: string };

  try {
    const result = await registerUser(String(username ?? ''), String(password ?? ''));
    res.status(201).json({ id: result.id, username: result.username });
  } catch (err) {
    if (err instanceof ValidationError) {
      res.status(422).json({ error: { code: err.code, message: err.message } });
      return;
    }
    if (err instanceof ConflictError) {
      res.status(409).json({ error: { code: err.code, message: err.message } });
      return;
    }
    throw err;
  }
}

export async function login(req: Request, res: Response): Promise<void> {
  const { username, password } = req.body as { username?: string; password?: string };

  try {
    const result = await loginUser(String(username ?? ''), String(password ?? ''));

    res.cookie('token', result.token, {
      httpOnly: true,
      sameSite: 'strict',
      path: '/',
      maxAge: COOKIE_MAX_AGE * 1000,
    });

    res.status(200).json({ id: result.id, username: result.username });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      res.status(401).json({ error: { code: err.code, message: err.message } });
      return;
    }
    throw err;
  }
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.cookie('token', '', {
    httpOnly: true,
    maxAge: 0,
  });
  res.status(200).json({ success: true });
}

export async function me(req: Request, res: Response): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    return;
  }

  try {
    const profile = await getUserProfile(userId);
    res.status(200).json(profile);
  } catch {
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
  }
}
