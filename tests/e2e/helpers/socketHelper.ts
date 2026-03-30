import { io, Socket } from 'socket.io-client';

const GAME_SERVER_URL = process.env.GAME_SERVER_URL ?? 'http://localhost:3000';

/**
 * Подключить гостевого Socket.IO клиента без JWT.
 */
export function connectGuest(guestId: string): Socket {
  return io(GAME_SERVER_URL, {
    query: { guestId },
    transports: ['websocket'],
  });
}

/**
 * Подключить авторизованного Socket.IO клиента с JWT cookie.
 */
export function connectAuthorized(jwtCookie: string): Socket {
  return io(GAME_SERVER_URL, {
    extraHeaders: { Cookie: jwtCookie },
    transports: ['websocket'],
  });
}

/**
 * Ожидать Socket.IO событие с таймаутом.
 */
export function waitForEvent<T = unknown>(
  socket: Socket,
  eventName: string,
  timeoutMs = 5000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout ${timeoutMs}ms exceeded waiting for event "${eventName}"`));
    }, timeoutMs);

    socket.once(eventName, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}
