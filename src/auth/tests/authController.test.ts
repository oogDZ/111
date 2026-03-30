/**
 * Unit-тесты authController — HTTP-слой (register, login, logout, me).
 * authService мокируется, реальной БД не требуется.
 *
 * Покрывает: TC-39 (201), TC-40–TC-43 (422/409), TC-44 (Set-Cookie), TC-45–TC-46 (401),
 *            TC-48 (logout), TC-49 (me)
 */

import request from 'supertest';
import express, { Application } from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';

const mockRegisterUser = jest.fn();
const mockLoginUser = jest.fn();
const mockGetUserProfile = jest.fn();

jest.mock('../src/services/authService', () => ({
  registerUser: mockRegisterUser,
  loginUser: mockLoginUser,
  getUserProfile: mockGetUserProfile,
}));

import { register, login, logout, me } from '../src/controllers/authController';
import { ValidationError, ConflictError, UnauthorizedError } from '../src/errors';

const JWT_SECRET = 'test-secret';

function makeApp(): Application {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  app.post('/register', register);
  app.post('/login', login);
  app.post('/logout', logout);
  app.get('/me', (req, _res, next) => {
    // Эмулировать jwtAuth: устанавливаем req.user если есть валидный cookie
    const token = req.cookies?.token as string | undefined;
    if (token) {
      try {
        const payload = jwt.verify(token, JWT_SECRET) as { sub: string; username: string };
        req.user = { id: payload.sub, username: payload.username };
      } catch {
        // невалидный токен — req.user не устанавливается
      }
    }
    next();
  }, me);

  return app;
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.JWT_SECRET = JWT_SECRET;
});

afterEach(() => {
  delete process.env.JWT_SECRET;
});

// ─── register ────────────────────────────────────────────────────────────────

describe('POST /register', () => {
  it('TC-39: успешная регистрация → 201 {id, username}', async () => {
    mockRegisterUser.mockResolvedValue({ id: 'user-id', username: 'player1' });

    const app = makeApp();
    const res = await request(app)
      .post('/register')
      .send({ username: 'player1', password: 'secret123' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 'user-id', username: 'player1' });
  });

  it('TC-40/41/42: ValidationError → 422 VALIDATION_ERROR', async () => {
    mockRegisterUser.mockRejectedValue(new ValidationError('Username must be 3-20 chars, [a-zA-Z0-9_]'));

    const app = makeApp();
    const res = await request(app)
      .post('/register')
      .send({ username: 'ab', password: 'secret123' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('TC-43: ConflictError → 409 CONFLICT', async () => {
    mockRegisterUser.mockRejectedValue(new ConflictError('Username already taken'));

    const app = makeApp();
    const res = await request(app)
      .post('/register')
      .send({ username: 'player1', password: 'secret123' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});

// ─── login ────────────────────────────────────────────────────────────────────

describe('POST /login', () => {
  it('TC-44: успешный вход → 200 {id, username} + Set-Cookie HttpOnly', async () => {
    const fakeToken = jwt.sign({ sub: 'user-id', username: 'player1' }, JWT_SECRET, { expiresIn: '24h' });
    mockLoginUser.mockResolvedValue({ id: 'user-id', username: 'player1', token: fakeToken });

    const app = makeApp();
    const res = await request(app)
      .post('/login')
      .send({ username: 'player1', password: 'secret123' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 'user-id', username: 'player1' });

    const setCookie = res.headers['set-cookie'] as string[] | string;
    const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    expect(cookieStr).toContain('token=');
    expect(cookieStr).toContain('HttpOnly');
    expect(cookieStr).toContain('SameSite=Strict');
    expect(cookieStr).toContain('Path=/');
    expect(cookieStr).toContain('Max-Age=86400');
  });

  it('TC-44: токен не возвращается в теле ответа', async () => {
    const fakeToken = jwt.sign({ sub: 'user-id', username: 'player1' }, JWT_SECRET);
    mockLoginUser.mockResolvedValue({ id: 'user-id', username: 'player1', token: fakeToken });

    const app = makeApp();
    const res = await request(app)
      .post('/login')
      .send({ username: 'player1', password: 'secret123' });

    expect(res.body.token).toBeUndefined();
  });

  it('TC-45/46: UnauthorizedError → 401 UNAUTHORIZED', async () => {
    mockLoginUser.mockRejectedValue(new UnauthorizedError('Invalid credentials'));

    const app = makeApp();
    const res = await request(app)
      .post('/login')
      .send({ username: 'player1', password: 'wrongpass' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

// ─── logout ───────────────────────────────────────────────────────────────────

describe('POST /logout', () => {
  it('TC-48: logout → 200 {success: true} + Set-Cookie Max-Age=0', async () => {
    const app = makeApp();
    const res = await request(app).post('/logout');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const setCookie = res.headers['set-cookie'] as string[] | string;
    const cookieStr = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    expect(cookieStr).toContain('Max-Age=0');
  });

  it('TC-48: logout идемпотентен — повторный вызов без cookie тоже возвращает 200', async () => {
    const app = makeApp();
    const res1 = await request(app).post('/logout');
    const res2 = await request(app).post('/logout');

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
  });
});

// ─── me ───────────────────────────────────────────────────────────────────────

describe('GET /me', () => {
  it('TC-49: с валидным JWT cookie → 200 {id, username, stats}', async () => {
    const token = jwt.sign({ sub: 'user-id', username: 'player1' }, JWT_SECRET);
    mockGetUserProfile.mockResolvedValue({
      id: 'user-id',
      username: 'player1',
      stats: { kills: 42, deaths: 15, timePlayed: 7200 },
    });

    const app = makeApp();
    const res = await request(app)
      .get('/me')
      .set('Cookie', `token=${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: 'user-id',
      username: 'player1',
      stats: { kills: 42, deaths: 15, timePlayed: 7200 },
    });
  });

  it('TC-49: без cookie (req.user не установлен) → 401', async () => {
    const app = makeApp();
    const res = await request(app).get('/me');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});
