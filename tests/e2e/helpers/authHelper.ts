const AUTH_URL = process.env.AUTH_URL ?? 'http://localhost:3001';

/**
 * Зарегистрировать нового пользователя.
 * POST /api/v1/auth/register
 */
export async function registerUser(
  username: string,
  password: string,
): Promise<{ id: string; username: string }> {
  const response = await fetch(`${AUTH_URL}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return response.json() as Promise<{ id: string; username: string }>;
}

/**
 * Войти как пользователь и вернуть Set-Cookie заголовок с JWT.
 * POST /api/v1/auth/login
 */
export async function loginUser(
  username: string,
  password: string,
): Promise<{ cookie: string; statusCode: number }> {
  const response = await fetch(`${AUTH_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const cookie = response.headers.get('set-cookie') ?? '';
  return { cookie, statusCode: response.status };
}

/**
 * Получить профиль текущего пользователя.
 * GET /api/v1/auth/me
 */
export async function getMe(cookie: string): Promise<{
  id: string;
  username: string;
  stats: { kills: number; deaths: number; timePlayed: number };
}> {
  const response = await fetch(`${AUTH_URL}/api/v1/auth/me`, {
    headers: { Cookie: cookie },
  });
  return response.json() as Promise<{
    id: string;
    username: string;
    stats: { kills: number; deaths: number; timePlayed: number };
  }>;
}
