import { test, expect } from '@playwright/test';
import { connectGuest, waitForEvent } from '../helpers/socketHelper';

/**
 * TC-65: E2E disconnect (STS-7, REQ-21, INT-1)
 *
 * Fixture: e2e_disconnect
 * player1: { guestId: "e2e-stay" }
 * player2: { guestId: "e2e-leave", disconnectAfterMs: 5000 }
 *
 * Сценарий: два гостевых клиента подключены → P2 вызывает disconnect() →
 * P1 получает playerLeft({playerId: P2_id}) в течение 2 секунд →
 * observer-клиент подтверждает: P2 отсутствует в gameState.
 */

/** Задержка перед отключением P2 (из fixture) */
const DISCONNECT_DELAY_MS = 5_000;

/** Таймаут ожидания playerLeft после отключения */
const PLAYER_LEFT_TIMEOUT_MS = 2_000;

test.describe('TC-65: E2E disconnect', () => {
  test('оба клиента подключены и получают gameState', async () => {
    const socketP1 = connectGuest('e2e-stay-check');
    const socketP2 = connectGuest('e2e-leave-check');

    try {
      const [stateP1, stateP2] = await Promise.all([
        waitForEvent<{ players: { id: string }[] }>(socketP1, 'gameState', 3_000),
        waitForEvent<{ players: { id: string }[] }>(socketP2, 'gameState', 3_000),
      ]);

      socketP1.emit('playerJoin', { class: 'assault', name: 'Stay' });
      socketP2.emit('playerJoin', { class: 'sniper', name: 'Leave' });

      await Promise.all([
        waitForEvent(socketP1, 'playerSpawned', 2_000),
        waitForEvent(socketP2, 'playerSpawned', 2_000),
      ]);

      expect(stateP1).toHaveProperty('players');
      expect(stateP2).toHaveProperty('players');
    } finally {
      socketP1.disconnect();
      socketP2.disconnect();
    }
  });

  test('P2 disconnect() → P1 получает playerLeft в течение 2 секунд', async () => {
    test.setTimeout(DISCONNECT_DELAY_MS + PLAYER_LEFT_TIMEOUT_MS + 5_000);

    const socketP1 = connectGuest('e2e-stay');
    const socketP2 = connectGuest('e2e-leave');

    try {
      await Promise.all([
        waitForEvent(socketP1, 'gameState', 3_000),
        waitForEvent(socketP2, 'gameState', 3_000),
      ]);

      socketP1.emit('playerJoin', { class: 'assault', name: 'Stay' });
      socketP2.emit('playerJoin', { class: 'sniper', name: 'Leave' });

      const [, spawnedP2] = await Promise.all([
        waitForEvent<{ playerId: string }>(socketP1, 'playerSpawned', 2_000),
        waitForEvent<{ playerId: string }>(socketP2, 'playerSpawned', 2_000),
      ]);

      // Начать ожидание playerLeft до отключения
      const playerLeftPromise = waitForEvent<{ playerId: string }>(
        socketP1,
        'playerLeft',
        PLAYER_LEFT_TIMEOUT_MS,
      );

      // Ждать 5 секунд, затем P2 отключается
      await new Promise<void>((resolve) => setTimeout(resolve, DISCONNECT_DELAY_MS));
      socketP2.disconnect();

      const playerLeftEvent = await playerLeftPromise;

      expect(playerLeftEvent.playerId).toBe(spawnedP2.playerId);
    } finally {
      if (socketP1.connected) {
        socketP1.disconnect();
      }
    }
  });

  test('observer-клиент получает gameState без P2 после его отключения', async () => {
    test.setTimeout(DISCONNECT_DELAY_MS + PLAYER_LEFT_TIMEOUT_MS + 8_000);

    const socketP1 = connectGuest('e2e-stay-obs');
    const socketP2 = connectGuest('e2e-leave-obs');
    const socketObserver = connectGuest('e2e-observer');

    try {
      await Promise.all([
        waitForEvent(socketP1, 'gameState', 3_000),
        waitForEvent(socketP2, 'gameState', 3_000),
      ]);

      socketP1.emit('playerJoin', { class: 'assault', name: 'StayObs' });
      socketP2.emit('playerJoin', { class: 'sniper', name: 'LeaveObs' });

      const [, spawnedP2] = await Promise.all([
        waitForEvent<{ playerId: string }>(socketP1, 'playerSpawned', 2_000),
        waitForEvent<{ playerId: string }>(socketP2, 'playerSpawned', 2_000),
      ]);

      // Ждать playerLeft на P1 после отключения P2
      const playerLeftPromise = waitForEvent<{ playerId: string }>(
        socketP1,
        'playerLeft',
        PLAYER_LEFT_TIMEOUT_MS,
      );

      await new Promise<void>((resolve) => setTimeout(resolve, DISCONNECT_DELAY_MS));
      socketP2.disconnect();

      await playerLeftPromise;

      // Подключить observer после отключения P2 и получить свежий gameState
      const observerState = await waitForEvent<{
        players: { id: string }[];
      }>(socketObserver, 'gameState', 3_000);

      // P2 должен отсутствовать в players list
      const p2InState = observerState.players.find(
        (p) => p.id === spawnedP2.playerId,
      );
      expect(p2InState).toBeUndefined();
    } finally {
      if (socketP1.connected) socketP1.disconnect();
      if (socketP2.connected) socketP2.disconnect();
      if (socketObserver.connected) socketObserver.disconnect();
    }
  });
});
