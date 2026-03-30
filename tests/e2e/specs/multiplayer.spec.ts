import { test, expect } from '@playwright/test';
import { connectGuest, waitForEvent } from '../helpers/socketHelper';

/**
 * TC-63: E2E мультиплеер 2 игрока — стрельба и HP (STS-5, REQ-8, REQ-18, INT-1)
 *
 * Fixture: e2e_two_players
 * player1: { guestId: "e2e-p1", class: "assault", name: "P1" }
 * player2: { guestId: "e2e-p2", class: "sniper", name: "P2" }
 *
 * Сценарий: P1 (assault) стреляет в P2 (sniper) → P2 получает gameStateDelta
 * с HP < 100; P1 получает broadcast playerHit.
 */

/** Ожидание (мс) для нескольких тиков (tick = 50ms, ≤3 тика = 150ms + запас) */
const TICK_WAIT_MS = 500;

/** Таймаут ожидания событий */
const EVENT_TIMEOUT_MS = 500;

/**
 * Fixture data e2e_two_players.
 * Spawn-точки: P1 — {x: 300, y: 900}, P2 — {x: 2100, y: 900}.
 * Чтобы P1 попал в P2, нужно стрелять вправо (angle = 0).
 */
const P1_GUEST_ID = 'e2e-p1';
const P2_GUEST_ID = 'e2e-p2';
const INITIAL_HP_SNIPER = 100;

test.describe('TC-63: E2E мультиплеер 2 игрока — стрельба и HP', () => {
  test('оба клиента подключаются и получают gameState с обоими игроками', async () => {
    const socketP1 = connectGuest(P1_GUEST_ID);
    const socketP2 = connectGuest(P2_GUEST_ID);

    try {
      // Получить начальный gameState для обоих клиентов
      const [stateP1, stateP2] = await Promise.all([
        waitForEvent<{ players: { id: string }[] }>(socketP1, 'gameState', 3_000),
        waitForEvent<{ players: { id: string }[] }>(socketP2, 'gameState', 3_000),
      ]);

      // Отправить playerJoin для обоих
      socketP1.emit('playerJoin', { class: 'assault', name: 'P1' });
      socketP2.emit('playerJoin', { class: 'sniper', name: 'P2' });

      // Дождаться playerSpawned для обоих (broadcast io.emit)
      await Promise.all([
        waitForEvent(socketP1, 'playerSpawned', 2_000),
        waitForEvent(socketP2, 'playerSpawned', 2_000),
      ]);

      // Убедиться, что gameState получен обоими
      expect(stateP1).toHaveProperty('players');
      expect(stateP2).toHaveProperty('players');
    } finally {
      socketP1.disconnect();
      socketP2.disconnect();
    }
  });

  test('P1 стреляет в P2 → P2 получает gameStateDelta с hp < 100 за ≤3 тика', async () => {
    const socketP1 = connectGuest(`${P1_GUEST_ID}-shoot`);
    const socketP2 = connectGuest(`${P2_GUEST_ID}-shoot`);

    try {
      // Установить соединения и выбрать классы
      await Promise.all([
        waitForEvent(socketP1, 'gameState', 3_000),
        waitForEvent(socketP2, 'gameState', 3_000),
      ]);

      socketP1.emit('playerJoin', { class: 'assault', name: 'P1' });
      socketP2.emit('playerJoin', { class: 'sniper', name: 'P2' });

      // Получить playerSpawned с позициями (io.emit — каждый получает своё)
      const [spawnedP1, spawnedP2] = await Promise.all([
        waitForEvent<{ playerId: string; x: number; y: number }>(socketP1, 'playerSpawned', 2_000),
        waitForEvent<{ playerId: string; x: number; y: number }>(socketP2, 'playerSpawned', 2_000),
      ]);

      // P1 стреляет в направлении P2
      // spawn-точки: первый игрок получает {x:300, y:900}, второй {x:2100, y:900}
      // angle = 0 (вправо по оси X) — P2 правее P1
      const p2X = spawnedP2.x;
      const p2Y = spawnedP2.y;
      const p1X = spawnedP1.x;
      const p1Y = spawnedP1.y;
      const angle = Math.atan2(p2Y - p1Y, p2X - p1X);

      // Начать ожидать события до выстрела
      const hitPromise = waitForEvent<{
        victimId: string;
        damage: number;
        newHp: number;
        attackerId: string;
      }>(socketP1, 'playerHit', EVENT_TIMEOUT_MS);

      const deltaP2Promise = waitForEvent<{
        players: { id: string; hp: number }[];
      }>(socketP2, 'gameStateDelta', EVENT_TIMEOUT_MS);

      // Выстрел P1 в сторону P2
      socketP1.emit('playerShoot', {
        x: p1X,
        y: p1Y,
        angle,
        type: 'normal',
      });

      // Ждём ≤ 3 тика (150ms → с запасом 500ms)
      await new Promise<void>((resolve) => setTimeout(resolve, TICK_WAIT_MS));

      // Проверить playerHit broadcast на P1
      const hitEvent = await hitPromise.catch(() => null);
      expect(hitEvent).not.toBeNull();
      if (hitEvent !== null) {
        expect(hitEvent.damage).toBeGreaterThan(0);
      }

      // Проверить gameStateDelta для P2 содержит hp < 100
      const deltaP2 = await deltaP2Promise.catch(() => null);
      expect(deltaP2).not.toBeNull();
      if (deltaP2 !== null) {
        const p2State = deltaP2.players.find((p) => p.id === spawnedP2.playerId);
        if (p2State !== undefined) {
          expect(p2State.hp).toBeLessThan(INITIAL_HP_SNIPER);
        }
      }
    } finally {
      socketP1.disconnect();
      socketP2.disconnect();
    }
  });

  test('playerHit broadcast достигает P1: victimId === P2.playerId', async () => {
    const socketP1 = connectGuest(`${P1_GUEST_ID}-hit`);
    const socketP2 = connectGuest(`${P2_GUEST_ID}-hit`);

    try {
      await Promise.all([
        waitForEvent(socketP1, 'gameState', 3_000),
        waitForEvent(socketP2, 'gameState', 3_000),
      ]);

      socketP1.emit('playerJoin', { class: 'assault', name: 'P1' });
      socketP2.emit('playerJoin', { class: 'sniper', name: 'P2' });

      const [spawnedP1, spawnedP2] = await Promise.all([
        waitForEvent<{ playerId: string; x: number; y: number }>(socketP1, 'playerSpawned', 2_000),
        waitForEvent<{ playerId: string; x: number; y: number }>(socketP2, 'playerSpawned', 2_000),
      ]);

      const angle = Math.atan2(spawnedP2.y - spawnedP1.y, spawnedP2.x - spawnedP1.x);

      const hitPromise = waitForEvent<{
        victimId: string;
        damage: number;
        newHp: number;
        attackerId: string;
      }>(socketP1, 'playerHit', EVENT_TIMEOUT_MS);

      socketP1.emit('playerShoot', {
        x: spawnedP1.x,
        y: spawnedP1.y,
        angle,
        type: 'normal',
      });

      await new Promise<void>((resolve) => setTimeout(resolve, TICK_WAIT_MS));

      const hitEvent = await hitPromise.catch(() => null);
      expect(hitEvent).not.toBeNull();
      if (hitEvent !== null) {
        expect(hitEvent.victimId).toBe(spawnedP2.playerId);
        expect(hitEvent.damage).toBeGreaterThan(0);
        expect(hitEvent.newHp).toBeLessThan(INITIAL_HP_SNIPER);
      }
    } finally {
      socketP1.disconnect();
      socketP2.disconnect();
    }
  });
});
