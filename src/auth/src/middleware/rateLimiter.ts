import { Request, Response, NextFunction } from 'express';
import { RateLimiterMemory } from 'rate-limiter-flexible';

const LOGIN_POINTS = 6;
const REGISTER_POINTS = 6;
const DURATION_SECONDS = 60;

const loginLimiter = new RateLimiterMemory({
  points: LOGIN_POINTS,
  duration: DURATION_SECONDS,
});

const registerLimiter = new RateLimiterMemory({
  points: REGISTER_POINTS,
  duration: DURATION_SECONDS,
});

export async function loginRateLimiter(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const key = req.ip ?? 'unknown';
  try {
    await loginLimiter.consume(key);
    next();
  } catch {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many login attempts, try again in 60s' },
    });
  }
}

export async function registerRateLimiter(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const key = req.ip ?? 'unknown';
  try {
    await registerLimiter.consume(key);
    next();
  } catch {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many login attempts, try again in 60s' },
    });
  }
}

export { loginLimiter, registerLimiter };
