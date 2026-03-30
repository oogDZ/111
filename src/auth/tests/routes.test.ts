import request from 'supertest';
import app, { server } from '../src/index';

afterAll((done) => {
  server.close(done);
});

describe('route registration', () => {
  it('POST /api/v1/auth/register is registered', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({});
    // 501 значит маршрут существует (stub-контроллер)
    expect(res.status).not.toBe(404);
  });

  it('POST /api/v1/auth/login is registered', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({});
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
