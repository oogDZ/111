/**
 * authApi.ts — HTTP client for auth REST API.
 *
 * Uses native fetch (not axios — see Design SVC-1 § 9).
 * All requests go through the Vite proxy /api → http://auth:3001.
 */

/** User profile returned by login, register, and getMe. */
export interface AuthUser {
  id: string;
  username: string;
}

/** Extended profile returned by GET /api/v1/auth/me. */
export interface AuthProfile extends AuthUser {
  stats: {
    kills: number;
    deaths: number;
    timePlayed: number;
  };
}

/** Shape of error body returned by auth service on 4xx. */
export interface AuthApiError {
  code: string;
  message?: string;
}

/** Result of an auth API call — either success data or an error. */
export type AuthResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: AuthApiError };

const BASE = '/api/v1/auth';

/**
 * Parse a fetch Response into an AuthResult.
 * Reads response body as JSON unconditionally.
 */
async function parseResponse<T>(res: Response): Promise<AuthResult<T>> {
  const body = await res.json().catch(() => ({}));
  if (res.ok) {
    return { ok: true, data: body as T };
  }
  return {
    ok: false,
    status: res.status,
    error: body as AuthApiError,
  };
}

/**
 * POST /api/v1/auth/login
 *
 * Authenticates user and sets JWT in httpOnly cookie via Set-Cookie header.
 *
 * @returns AuthResult<AuthUser>
 *   - ok=true, 200: user profile
 *   - ok=false, 401: UNAUTHORIZED (wrong credentials)
 *   - ok=false, 429: RATE_LIMITED
 */
export async function login(
  username: string,
  password: string,
): Promise<AuthResult<AuthUser>> {
  const res = await fetch(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ username, password }),
  });
  return parseResponse<AuthUser>(res);
}

/**
 * POST /api/v1/auth/register
 *
 * Registers a new user account.
 *
 * @returns AuthResult<AuthUser>
 *   - ok=true, 201: created user profile
 *   - ok=false, 409: CONFLICT (username taken)
 *   - ok=false, 422: VALIDATION_ERROR
 */
export async function register(
  username: string,
  password: string,
): Promise<AuthResult<AuthUser>> {
  const res = await fetch(`${BASE}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ username, password }),
  });
  return parseResponse<AuthUser>(res);
}

/**
 * POST /api/v1/auth/logout
 *
 * Clears the JWT cookie. Idempotent — always succeeds.
 *
 * @returns AuthResult<{ success: boolean }>
 */
export async function logout(): Promise<AuthResult<{ success: boolean }>> {
  const res = await fetch(`${BASE}/logout`, {
    method: 'POST',
    credentials: 'include',
  });
  return parseResponse<{ success: boolean }>(res);
}

/**
 * GET /api/v1/auth/me
 *
 * Returns the authenticated user's profile and statistics.
 * Requires JWT in cookie (set after login).
 *
 * @returns AuthResult<AuthProfile>
 *   - ok=true, 200: user profile with stats
 *   - ok=false, 401: UNAUTHORIZED (missing or invalid JWT)
 */
export async function getMe(): Promise<AuthResult<AuthProfile>> {
  const res = await fetch(`${BASE}/me`, {
    credentials: 'include',
  });
  return parseResponse<AuthProfile>(res);
}
