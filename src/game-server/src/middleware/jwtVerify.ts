// jwtVerify — верификация JWT из Socket.IO handshake cookie
// SSOT: Design SVC-2 § 5, § 9 | Issue #27 (TASK-21)
//
// Stateless JWT верификация без обращения к auth-сервису.
// При валидном JWT — возвращает {userId, username}.
// При отсутствии/невалидном/истёкшем JWT — возвращает null (гостевой режим).

import type { Socket } from "socket.io";
import jwt from "jsonwebtoken";

// ---------------------------------------------------------------------------
// AuthResult — результат верификации handshake
// ---------------------------------------------------------------------------

export interface AuthResult {
  userId: string;
  username: string;
}

// ---------------------------------------------------------------------------
// extractUserFromHandshake — парсит cookie и верифицирует JWT
// ---------------------------------------------------------------------------

/**
 * Извлекает пользователя из Socket.IO handshake.
 *
 * @param socket - Socket.IO сокет (читает headers.cookie из handshake)
 * @returns AuthResult если JWT валиден, null — если токен отсутствует или невалиден
 */
export function extractUserFromHandshake(socket: Socket): AuthResult | null {
  const cookieHeader = socket.handshake.headers["cookie"];

  if (!cookieHeader) {
    return null;
  }

  // Найти значение поля token=<JWT> в cookie строке
  const tokenCookie = cookieHeader
    .split("; ")
    .find((c) => c.startsWith("token="));

  if (!tokenCookie) {
    return null;
  }

  const token = tokenCookie.slice("token=".length);

  if (!token) {
    return null;
  }

  const secret = process.env["JWT_SECRET"];

  if (!secret) {
    console.error("[jwtVerify] JWT_SECRET is not set — treating as guest");
    return null;
  }

  try {
    const payload = jwt.verify(token, secret) as { sub?: string; username?: string };
    const userId = payload.sub;
    const username = payload.username;

    if (!userId || !username) {
      return null;
    }

    return { userId, username };
  } catch (err) {
    if (err instanceof jwt.JsonWebTokenError || err instanceof jwt.TokenExpiredError) {
      // Ожидаемые ошибки: невалидный/истёкший токен — гостевой режим
      return null;
    }

    console.error("[jwtVerify] unexpected error verifying JWT:", err);
    return null;
  }
}
