import request from 'supertest';
import express, { Application } from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { jwtAuth } from '../src/middleware/jwtAuth';
import { internalAuth } from '../src/middleware/internalAuth';
import { loginRateLimiter, registerRateLimiter, loginLimiter, registerLimiter } from '../src/middleware/rateLimiter';

const JWT_SECRET = 'test-secret';
const INTERNAL_SECRET = 'test-internal-secret';

function makeApp(): Application {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  return app;
}

// ─── jwtAuth ───────────────────────────────────────────────────────────────

describe('jwtAuth middleware', () => {
  let app: Application;

  beforeEach(() => {
    process.env.JWT_SECRET = JWT_SECRET;
    app = makeApp();
    app.get('/protected', jwtAuth, (_req, res) => {
      res.json({ user: _req.user });
    });
  });

  afterEach(() => {
    delete process.env.JWT_SECRET;
  });

  it('returns 401 when no cookie provided (TC-49, TC-50)', async () => {
    const res = await request(app).get('/protected');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 when token is invalid', async () => {
    const res = await request(app)
      .get('/protected')
      .set('Cookie', 'token=invalid.token.value');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('passes req.user when valid JWT cookie provided (TC-49)', async () => {
    const token = jwt.sign({ sub: 'user-123', username: 'player1' }, JWT_SECRET);
    const res = await request(app)
      .get('/protected')
      .set('Cookie', `token=${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 'user-123', username: 'player1' });
  });
});

// ─── internalAuth ──────────────────────────────────────────────────────────

describe('internalAuth middleware', () => {
  let app: Application;

  beforeEach(() => {
    process.env.INTERNAL_SECRET = INTERNAL_SECRET;
    app = makeApp();
    app.post('/internal/test', internalAuth, (_req, res) => {
      res.json({ ok: true });
    });
  });

  afterEach(() => {
    delete process.env.INTERNAL_SECRET;
  });

  it('returns 401 when X-Internal-Secret is missing (TC-52)', async () => {
    const res = await request(app).post('/internal/test');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 when X-Internal-Secret is wrong (TC-52)', async () => {
    const res = await request(app)
      .post('/internal/test')
      .set('X-Internal-Secret', 'wrong-secret');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('passes when X-Internal-Secret is correct', async () => {
    const res = await request(app)
      .post('/internal/test')
      .set('X-Internal-Secret', INTERNAL_SECRET);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});

// ─── rateLimiter ───────────────────────────────────────────────────────────

describe('rateLimiter middleware', () => {
  let loginApp: Application;
  let registerApp: Application;

  beforeEach(async () => {
    // Сбросить счётчики перед каждым тестом
    await loginLimiter.delete('::ffff:127.0.0.1');
    await loginLimiter.delete('127.0.0.1');
    await registerLimiter.delete('::ffff:127.0.0.1');
    await registerLimiter.delete('127.0.0.1');

    loginApp = makeApp();
    loginApp.post('/api/v1/auth/login', loginRateLimiter, (_req, res) => {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' } });
    });

    registerApp = makeApp();
    registerApp.post('/api/v1/auth/register', registerRateLimiter, (_req, res) => {
      res.status(201).json({ id: 'abc', username: 'player1' });
    });
  });

  it('allows 6 requests and blocks 7th for login (TC-54)', async () => {
    for (let i = 0; i < 6; i++) {
      const res = await request(loginApp).post('/api/v1/auth/login');
      expect(res.status).not.toBe(429);
    }
    const res = await request(loginApp).post('/api/v1/auth/login');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('allows 6 requests and blocks 7th for register (TC-55)', async () => {
    for (let i = 0; i < 6; i++) {
      const res = await request(registerApp).post('/api/v1/auth/register');
      expect(res.status).not.toBe(429);
    }
    const res = await request(registerApp).post('/api/v1/auth/register');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('login and register counters are independent', async () => {
    // Исчерпать login-лимит
    for (let i = 0; i < 6; i++) {
      await request(loginApp).post('/api/v1/auth/login');
    }
    const loginBlocked = await request(loginApp).post('/api/v1/auth/login');
    expect(loginBlocked.status).toBe(429);

    // Register должен продолжать работать
    const registerOk = await request(registerApp).post('/api/v1/auth/register');
    expect(registerOk.status).not.toBe(429);
  });
});
