/**
 * Unit tests for authApi.ts
 *
 * TC-2 (partial): verifies that login/register/getMe/logout call the
 * correct endpoints with correct method, headers, and credentials,
 * and parse responses properly including error status codes.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { login, register, logout, getMe } from '../../services/authApi';

// ---------------------------------------------------------------------------
// Mock fetch
// ---------------------------------------------------------------------------

function mockFetch(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: vi.fn().mockResolvedValue(body),
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const USER_FIXTURE = { id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', username: 'player1' };

const PROFILE_FIXTURE = {
  ...USER_FIXTURE,
  stats: { kills: 0, deaths: 0, timePlayed: 0 },
};

// ---------------------------------------------------------------------------
// login
// ---------------------------------------------------------------------------

describe('authApi.login', () => {
  it('calls POST /api/v1/auth/login with correct body and credentials', async () => {
    mockFetch(200, USER_FIXTURE);

    await login('player1', 'secret123');

    const fetchMock = vi.mocked(global.fetch);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/login');
    expect(opts.method).toBe('POST');
    expect(opts.credentials).toBe('include');
    expect(JSON.parse(opts.body as string)).toEqual({
      username: 'player1',
      password: 'secret123',
    });
  });

  it('returns ok=true with user data on 200', async () => {
    mockFetch(200, USER_FIXTURE);

    const result = await login('player1', 'secret123');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual(USER_FIXTURE);
    }
  });

  it('returns ok=false with status 401 on wrong credentials', async () => {
    mockFetch(401, { code: 'UNAUTHORIZED' });

    const result = await login('player1', 'wrong');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(401);
      expect(result.error.code).toBe('UNAUTHORIZED');
    }
  });

  it('returns ok=false with status 422 on validation error', async () => {
    mockFetch(422, { code: 'VALIDATION_ERROR' });

    const result = await login('', '');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(422);
    }
  });
});

// ---------------------------------------------------------------------------
// register
// ---------------------------------------------------------------------------

describe('authApi.register', () => {
  it('calls POST /api/v1/auth/register with correct body', async () => {
    mockFetch(201, USER_FIXTURE);

    await register('player1', 'secret123');

    const fetchMock = vi.mocked(global.fetch);
    const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/register');
    expect(opts.method).toBe('POST');
    expect(JSON.parse(opts.body as string)).toEqual({
      username: 'player1',
      password: 'secret123',
    });
  });

  it('returns ok=true with user data on 201', async () => {
    mockFetch(201, USER_FIXTURE);

    const result = await register('player1', 'secret123');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.id).toBe(USER_FIXTURE.id);
    }
  });

  it('returns ok=false with status 409 when username is taken', async () => {
    mockFetch(409, { code: 'CONFLICT' });

    const result = await register('taken', 'pass');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error.code).toBe('CONFLICT');
    }
  });

  it('returns ok=false with status 422 on validation error', async () => {
    mockFetch(422, { code: 'VALIDATION_ERROR' });

    const result = await register('x', '');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(422);
    }
  });
});

// ---------------------------------------------------------------------------
// logout
// ---------------------------------------------------------------------------

describe('authApi.logout', () => {
  it('calls POST /api/v1/auth/logout with credentials:include', async () => {
    mockFetch(200, { success: true });

    await logout();

    const fetchMock = vi.mocked(global.fetch);
    const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/logout');
    expect(opts.method).toBe('POST');
    expect(opts.credentials).toBe('include');
  });

  it('returns ok=true with {success:true} on 200', async () => {
    mockFetch(200, { success: true });

    const result = await logout();

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.success).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// getMe
// ---------------------------------------------------------------------------

describe('authApi.getMe', () => {
  it('calls GET /api/v1/auth/me with credentials:include', async () => {
    mockFetch(200, PROFILE_FIXTURE);

    await getMe();

    const fetchMock = vi.mocked(global.fetch);
    const [url, opts] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/auth/me');
    // GET has no method property set explicitly — defaults to GET
    expect(opts.method).toBeUndefined();
    expect(opts.credentials).toBe('include');
  });

  it('returns ok=true with profile including stats on 200', async () => {
    mockFetch(200, PROFILE_FIXTURE);

    const result = await getMe();

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.username).toBe('player1');
      expect(result.data.stats.kills).toBe(0);
    }
  });

  it('returns ok=false with status 401 when not authenticated', async () => {
    mockFetch(401, { code: 'UNAUTHORIZED' });

    const result = await getMe();

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(401);
    }
  });
});
