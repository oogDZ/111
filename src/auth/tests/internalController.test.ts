/**
 * Unit-тесты internalController — POST /internal/match-result.
 * statsService и authService мокируются — реальная БД не требуется.
 *
 * Покрывает: TC-51 (200), TC-52 (401 — internalAuth), TC-53 (404)
 */

// Мок authService до импорта app
jest.mock('../src/services/authService', () => ({
  registerUser: jest.fn(),
  loginUser: jest.fn(),
  getUserProfile: jest.fn(),
}));

// Мок statsService до импорта app
jest.mock('../src/services/statsService', () => ({
  recordMatchResult: jest.fn(),
  getStats: jest.fn(),
}));

import request from 'supertest';
import app, { server } from '../src/index';
import { NotFoundError } from '../src/errors';
import { recordMatchResult } from '../src/services/statsService';

const INTERNAL_SECRET = 'test-internal-secret';

afterAll((done) => {
  server.close(done);
});

beforeEach(() => {
  process.env.INTERNAL_SECRET = INTERNAL_SECRET;
  jest.clearAllMocks();
});

afterEach(() => {
  delete process.env.INTERNAL_SECRET;
});

describe('POST /internal/match-result', () => {
  it('TC-51: 200 {success: true} при корректном запросе', async () => {
    (recordMatchResult as jest.Mock).mockResolvedValueOnce(undefined);

    const res = await request(app)
      .post('/internal/match-result')
      .set('X-Internal-Secret', INTERNAL_SECRET)
      .send({ userId: 'user-1', kills: 5, deaths: 2, timePlayed: 300 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(recordMatchResult).toHaveBeenCalledWith('user-1', 5, 2, 300);
  });

  it('TC-52: 401 при отсутствующем X-Internal-Secret', async () => {
    const res = await request(app)
      .post('/internal/match-result')
      .send({ userId: 'user-1', kills: 5, deaths: 2, timePlayed: 300 });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(recordMatchResult).not.toHaveBeenCalled();
  });

  it('TC-52: 401 при неверном X-Internal-Secret', async () => {
    const res = await request(app)
      .post('/internal/match-result')
      .set('X-Internal-Secret', 'wrong-secret')
      .send({ userId: 'user-1', kills: 5, deaths: 2, timePlayed: 300 });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(recordMatchResult).not.toHaveBeenCalled();
  });

  it('TC-53: 404 при несуществующем userId', async () => {
    (recordMatchResult as jest.Mock).mockRejectedValueOnce(
      new NotFoundError('User not found'),
    );

    const res = await request(app)
      .post('/internal/match-result')
      .set('X-Internal-Secret', INTERNAL_SECRET)
      .send({ userId: 'non-existent', kills: 5, deaths: 2, timePlayed: 300 });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('User not found');
  });
});
