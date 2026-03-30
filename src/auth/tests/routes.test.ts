/**
 * Регрессионные тесты регистрации маршрутов.
 * Проверяет, что все маршруты зарегистрированы и возвращают ожидаемый статус.
 *
 * authService и statsService мокируются — реальная БД не требуется.
 */

// Мок authService до импорта app
jest.mock('../src/services/authService', () => ({
  registerUser: jest.fn().mockResolvedValue({ id: 'user-id', username: 'player1' }),
  loginUser: jest.fn().mockResolvedValue({ id: 'user-id', username: 'player1', token: 'fake-token' }),
  getUserProfile: jest.fn().mockResolvedValue({
    id: 'user-id',
    username: 'player1',
    stats: { kills: 0, deaths: 0, timePlayed: 0 },
  }),
}));

// Мок statsService до импорта app
jest.mock('../src/services/statsService', () => ({
  recordMatchResult: jest.fn().mockResolvedValue(undefined),
  getStats: jest.fn(),
}));

import request from 'supertest';
import app, { server } from '../src/index';

afterAll((done) => {
  server.close(done);
});

describe('route registration', () => {
  it('POST /api/v1/auth/register is registered', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      username: 'player1',
      password: 'secret123',
    });
    // 201 — маршрут зарегистрирован и контроллер работает
    expect(res.status).not.toBe(404);
  });

  it('POST /api/v1/auth/login is registered', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      username: 'player1',
      password: 'secret123',
    });
    expect(res.status).not.toBe(404);
  });

  it('POST /api/v1/auth/logout is registered', async () => {
    const res = await request(app).post('/api/v1/auth/logout').send({});
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('GET /api/v1/auth/me without cookie returns 401 (TC-49, TC-50)', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('POST /internal/match-result without secret returns 401 (TC-52)', async () => {
    const res = await request(app).post('/internal/match-result').send({});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});
