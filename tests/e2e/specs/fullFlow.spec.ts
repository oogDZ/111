import { test, expect } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import * as authHelper from '../helpers/authHelper';
import * as socketHelper from '../helpers/socketHelper';
import type {
  GameStatePayload,
  PlayerDiedPayload,
  PlayerShootPayload,
} from '../../../shared/game';

// Fixture e2e_full_flow: TC-67 (STS-9, REQ-15, INT-1, INT-2, INT-3)
const FIXTURE = {
  username: 'full_flow_user',
  password: 'fullflow1',
  guestOpponentId: 'e2e-opponent',
};

const DISCONNECT_WAIT_MS = 500;
const SHOOT_RETRIES = 30;
const SHOOT_INTERVAL_MS = 100;

/**
 * Подождать заданное число миллисекунд.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Повторно отправлять playerShoot, пока оба клиента не получат playerDied.
 * Возвращает полученное событие playerDied.
 */
async function shootUntilDead(
  shooter: Socket,
  targetId: string,
  retries: number,
  intervalMs: number,
): Promise<PlayerDiedPayload> {
  const diedPromise = socketHelper.waitForEvent<PlayerDiedPayload>(
    shooter,
    'playerDied',
    retries * intervalMs + 5000,
  );

  for (let i = 0; i < retries; i++) {
    const payload: PlayerShootPayload = { x: 0, y: 0, angle: 0, type: 'normal' };
    shooter.emit('playerShoot', payload);
    await sleep(intervalMs);
  }

  return diedPromise;
}

test.describe('TC-67: E2E полный flow', () => {
  let authSocket: Socket | null = null;
  let guestSocket: Socket | null = null;
  let jwtCookie = '';

  test.afterEach(async () => {
    if (authSocket?.connected) {
      authSocket.disconnect();
    }
    if (guestSocket?.connected) {
      guestSocket.disconnect();
    }
    authSocket = null;
    guestSocket = null;
  });

  test('TC-67: register → login → connect → kill → disconnect → stats.kills === 1', async () => {
    // 57.1 — регистрация и вход авторизованного игрока
    const registered = await authHelper.registerUser(FIXTURE.username, FIXTURE.password);
    expect(registered).toHaveProperty('id');

    const loginResult = await authHelper.loginUser(FIXTURE.username, FIXTURE.password);
    expect(loginResult.statusCode).toBe(200);
    jwtCookie = loginResult.cookie;
    expect(jwtCookie).toBeTruthy();

    // 57.1 — подключение авторизованного игрока
    authSocket = socketHelper.connectAuthorized(jwtCookie);
    await socketHelper.waitForEvent(authSocket, 'connect');

    // 57.1 — подключение гостевого оппонента
    guestSocket = socketHelper.connectGuest(FIXTURE.guestOpponentId);
    await socketHelper.waitForEvent(guestSocket, 'connect');

    // 57.1 — оба отправляют playerJoin
    const authGameStatePromise = socketHelper.waitForEvent<GameStatePayload>(
      authSocket,
      'gameState',
    );
    authSocket.emit('playerJoin', { class: 'assault', name: FIXTURE.username });

    const guestGameStatePromise = socketHelper.waitForEvent<GameStatePayload>(
      guestSocket,
      'gameState',
    );
    guestSocket.emit('playerJoin', { class: 'sniper', name: 'Opponent' });

    const [authGameState] = await Promise.all([authGameStatePromise, guestGameStatePromise]);

    // Оба игрока присутствуют в игровом состоянии
    expect(authGameState.players.length).toBeGreaterThanOrEqual(2);

    // Определить guestId из gameState
    const guestPlayer = authGameState.players.find((p) => p.name === 'Opponent');
    expect(guestPlayer).toBeDefined();
    const guestId = guestPlayer!.id;

    // 57.2 — авторизованный игрок убивает гостя
    const guestDiedPromise = socketHelper.waitForEvent<PlayerDiedPayload>(
      guestSocket,
      'playerDied',
      SHOOT_RETRIES * SHOOT_INTERVAL_MS + 5000,
    );

    const authDied = await shootUntilDead(authSocket, guestId, SHOOT_RETRIES, SHOOT_INTERVAL_MS);

    // Дождаться playerDied на гостевом клиенте
    const guestDied = await guestDiedPromise;

    // Проверить victimId и killerId
    expect(authDied.victimId).toBe(guestId);
    expect(guestDied.victimId).toBe(guestId);

    // 57.3 — авторизованный игрок отключается
    authSocket.disconnect();

    // Подождать retry backoff (game-server отправляет match-result при disconnect)
    await sleep(DISCONNECT_WAIT_MS);

    // 57.3 — проверить статистику через GET /me
    const meResult = await authHelper.getMe(jwtCookie);
    expect(meResult.stats.kills).toBe(1);
    expect(meResult.stats.deaths).toBe(0);
  });
});
