import { Request, Response, NextFunction } from 'express';

export function internalAuth(req: Request, res: Response, next: NextFunction): void {
  const secret = process.env.INTERNAL_SECRET;
  const provided = req.headers['x-internal-secret'];

  if (!secret || provided !== secret) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Invalid internal secret' },
    });
    return;
  }

  next();
}
