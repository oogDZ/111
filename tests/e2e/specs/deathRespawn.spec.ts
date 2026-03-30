import { test, expect } from '@playwright/test';
import { connectGuest, waitForEvent } from '../helpers/socketHelper';

/**
 * TC-64: E2E смерть и респаун (STS-6, REQ-9, INT-1)
 *
 * Fixture: e2e_death_respawn
 * attacker: { class: "assault", bullets: 10 }
 * victim: { class: "sniper", hp: 100 }
 * respawnClass: "tank"
 *
 * Сценарий: P1 (assault) повторяет выстрелы по P2 (sniper, 100 HP) →
 * оба получают playerDied; P2 отправляет playerRespawn(tank) →
 * оба получают playerSpawned с hp: 200.
 */

/** Урон за один выстрел assault = 10 (ClassConfig.damage) */
const ASSAULT_DAMAGE = 10;

/** HP снайпера = 100; нужно 10 попаданий */
const SNIPER_HP = 100;

/** Количество выстрелов для гарантированного убийства снайпера */
const SHOTS_NEEDED = Math.ceil(SNIPER_HP / ASSAULT_DAMAGE) + 2;

/** Задержка между выстрелами (≥ 1 тик = 50ms) */
const SHOT_INTERVAL_MS = 60;

/** Таймаут ожидания смерти */
const DEATH_TIMEOUT_MS = 5_000;

/** HP Танка после респауна = 200 */
const TANK_HP = 200;

test.describe('TC-64: E2E смерть и респаун', () => {
  test('повторные playerShoot → оба клиента получают playerDied', async () => {
    test.setTimeout(DEATH_TIMEOUT_MS + 5_000);

    const socketP1 = connectGuest('e2e-death-p1');
    const socketP2 = connectGuest('e2e-death-p2');

    try {
      await Promise.all([
        waitForEvent(socketP1, 'gameState', 3_000),
        waitForEvent(socketP2, 'gameState', 3_000),
      ]);

      socketP1.emit('playerJoin', { class: 'assault', name: 'DeathP1' });
      socketP2.emit('playerJoin', { class: 'sniper', name: 'DeathP2' });

      const [spawnedP1, spawnedP2] = await Promise.all([
        waitForEvent<{ playerId: string; x: number; y: number }>(socketP1, 'playerSpawned', 2_000),
        waitForEvent<{ playerId: string; x: number; y: number }>(socketP2, 'playerSpawned', 2_000),
      ]);

      // Начать ожидать playerDied с обеих сторон до первого выстрела
      const diedOnP1Promise = waitForEvent<{
        victimId: string;
        killerId: string;
      }>(socketP1, 'playerDied', DEATH_TIMEOUT_MS);

      const diedOnP2Promise = waitForEvent<{
        victimId: string;
        killerId: string;
      }>(socketP2, 'playerDied', DEATH_TIMEOUT_MS);

      // Угол от P1 к P2
      const angle = Math.atan2(
        spawnedP2.y - spawnedP1.y,
        spawnedP2.x - spawnedP1.x,
      );

      // Повторять выстрелы до заданного числа для гарантированной смерти P2
      for (let i = 0; i < SHOTS_NEEDED; i++) {
        socketP1.emit('playerShoot', {
          x: spawnedP1.x,
          y: spawnedP1.y,
          angle,
          type: 'normal',
        });
        await new Promise<void>((resolve) => setTimeout(resolve, SHOT_INTERVAL_MS));
      }

      // Оба клиента должны получить playerDied
      const [diedOnP1, diedOnP2] = await Promise.all([
        diedOnP1Promise,
        diedOnP2Promise,
      ]);

      expect(diedOnP1.victimId).toBe(spawnedP2.playerId);
      expect(diedOnP1.killerId).toBe(spawnedP1.playerId);

      expect(diedOnP2.victimId).toBe(spawnedP2.playerId);
      expect(diedOnP2.killerId).toBe(spawnedP1.playerId);
    } finally {
      socketP1.disconnect();
      socketP2.disconnect();
    }
  });

  test('playerRespawn(tank) → оба клиента получают playerSpawned с hp: 200', async () => {
    test.setTimeout(DEATH_TIMEOUT_MS + 8_000);

    const socketP1 = connectGuest('e2e-respawn-p1');
    const socketP2 = connectGuest('e2e-respawn-p2');

    try {
      await Promise.all([
        waitForEvent(socketP1, 'gameState', 3_000),
        waitForEvent(socketP2, 'gameState', 3_000),
      ]);

      socketP1.emit('playerJoin', { class: 'assault', name: 'RespawnP1' });
      socketP2.emit('playerJoin', { class: 'sniper', name: 'RespawnP2' });

      const [spawnedP1, spawnedP2] = await Promise.all([
        waitForEvent<{ playerId: string; x: number; y: number }>(socketP1, 'playerSpawned', 2_000),
        waitForEvent<{ playerId: string; x: number; y: number }>(socketP2, 'playerSpawned', 2_000),
      ]);

      const angle = Math.atan2(
        spawnedP2.y - spawnedP1.y,
        spawnedP2.x - spawnedP1.x,
      );

      // Дождаться смерти P2
      const diedPromise = waitForEvent<{ victimId: string }>(
        socketP2,
        'playerDied',
        DEATH_TIMEOUT_MS,
      );

      for (let i = 0; i < SHOTS_NEEDED; i++) {
        socketP1.emit('playerShoot', {
          x: spawnedP1.x,
          y: spawnedP1.y,
          angle,
          type: 'normal',
        });
        await new Promise<void>((resolve) => setTimeout(resolve, SHOT_INTERVAL_MS));
      }

      await diedPromise;

      // P2 отправляет playerRespawn с классом tank.
      // Сервер не требует ожидания 30 секунд (это клиентская задержка в DeathOverlay).
      // В e2e-тесте проверяем серверное поведение без клиентского UI таймера.
      const respawnOnP1Promise = waitForEvent<{
        playerId: string;
        hp: number;
        class: string;
      }>(socketP1, 'playerSpawned', 3_000);

      const respawnOnP2Promise = waitForEvent<{
        playerId: string;
        hp: number;
        class: string;
      }>(socketP2, 'playerSpawned', 3_000);

      socketP2.emit('playerRespawn', { class: 'tank' });

      const [respawnP1, respawnP2] = await Promise.all([
        respawnOnP1Promise,
        respawnOnP2Promise,
      ]);

      // Оба клиента получили playerSpawned с hp Танка = 200
      expect(respawnP1.playerId).toBe(spawnedP2.playerId);
      expect(respawnP1.hp).toBe(TANK_HP);

      expect(respawnP2.playerId).toBe(spawnedP2.playerId);
      expect(respawnP2.hp).toBe(TANK_HP);
    } finally {
      socketP1.disconnect();
      socketP2.disconnect();
    }
  });
});
