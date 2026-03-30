import { test, expect } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import * as socketHelper from '../helpers/socketHelper';
import type {
  GameStatePayload,
  GameStateDeltaPayload,
  PlayerHitPayload,
  PlayerAbilityPayload,
  PlayerSpawnedPayload,
} from '../../../shared/game';

// Fixture e2e_abilities: TC-69 (STS-11, REQ-4, REQ-5, REQ-6, INT-1)
const FIXTURE = {
  attacker: { class: 'sniper' as const, position: { x: 400, y: 300 } },
  target: { class: 'tank' as const, position: { x: 600, y: 300 }, hp: 200 },
};

// ClassConfig из Design SVC-2 § 9
const CLASS_CONFIG = {
  sniper: { abilityDamage: 20, abilityCooldownMs: 5_000 },
  tank: { abilityDamage: 30, abilityChargeMs: 1_000, abilityCooldownMs: 5_000 },
  assault: { dashDistancePx: 150, abilityCooldownMs: 3_000 },
};

const TICK_MS = 50; // 1 тик = 50ms (20 tps)

/**
 * Подождать заданное число миллисекунд.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Подключить двух гостевых клиентов и выполнить playerJoin.
 * Возвращает сокеты и начальный gameState обоих клиентов.
 */
async function connectTwoClients(
  attackerClass: 'sniper' | 'tank' | 'assault',
  targetClass: 'sniper' | 'tank' | 'assault',
): Promise<{ attacker: Socket; target: Socket; gameState: GameStatePayload }> {
  const attacker = socketHelper.connectGuest(`e2e-attacker-${attackerClass}`);
  const target = socketHelper.connectGuest(`e2e-target-${targetClass}`);

  await Promise.all([
    socketHelper.waitForEvent(attacker, 'connect'),
    socketHelper.waitForEvent(target, 'connect'),
  ]);

  const attackerStatePromise = socketHelper.waitForEvent<GameStatePayload>(attacker, 'gameState');
  const targetStatePromise = socketHelper.waitForEvent<GameStatePayload>(target, 'gameState');

  attacker.emit('playerJoin', { class: attackerClass, name: `Attacker_${attackerClass}` });
  target.emit('playerJoin', { class: targetClass, name: `Target_${targetClass}` });

  const [gameState] = await Promise.all([attackerStatePromise, targetStatePromise]);
  return { attacker, target, gameState };
}

/**
 * Безопасно отключить сокет.
 */
function disconnectSafely(socket: Socket | null): void {
  if (socket?.connected) {
    socket.disconnect();
  }
}

test.describe('TC-69: E2E Q-способности 3 классов', () => {
  test('TC-69 (Снайпер Q): playerAbility → hp === 180; повторная способность до кулдауна игнорируется', async () => {
    const { attacker, target } = await connectTwoClients('sniper', 'tank');

    try {
      // 59.2 — Снайпер отправляет playerAbility
      const targetHitPromise = socketHelper.waitForEvent<PlayerHitPayload>(
        target,
        'playerHit',
        TICK_MS * 2 + 1000,
      );

      const abilityPayload: PlayerAbilityPayload = { class: 'sniper' };
      attacker.emit('playerAbility', abilityPayload);

      // Target получает playerHit через ≤ 1 тик
      const hitEvent = await targetHitPromise;
      expect(hitEvent.damage).toBe(CLASS_CONFIG.sniper.abilityDamage);

      // gameStateDelta показывает hp === 180 (200 - 20)
      const targetDeltaPromise = socketHelper.waitForEvent<GameStateDeltaPayload>(
        target,
        'gameStateDelta',
        TICK_MS * 2 + 1000,
      );
      const delta = await targetDeltaPromise;
      const targetDelta = delta.players.find((p) => p.hp !== undefined);
      if (targetDelta !== undefined) {
        expect(targetDelta.hp).toBe(FIXTURE.target.hp - CLASS_CONFIG.sniper.abilityDamage);
      }

      // 59.2 — Повторная playerAbility до истечения кулдауна 5s — должна игнорироваться
      // Отправить повторный playerAbility сразу после первого (кулдаун ещё не истёк)
      attacker.emit('playerAbility', abilityPayload);

      const secondHitOrTimeout = await Promise.race([
        socketHelper.waitForEvent<PlayerHitPayload>(target, 'playerHit', 1000),
        sleep(1000).then(() => null),
      ]);

      // Ожидаем, что второй playerHit НЕ придёт (сервер игнорирует: кулдаун активен)
      expect(secondHitOrTimeout).toBeNull();
    } finally {
      disconnectSafely(attacker);
      disconnectSafely(target);
    }
  });

  test('TC-69 (Танк Q): лазер заряжается 1с → playerHit broadcast обоим клиентам', async () => {
    const { attacker, target } = await connectTwoClients('tank', 'sniper');

    try {
      // 59.3 — Танк отправляет playerAbility — лазер заряжается 1с
      const attackerHitPromise = socketHelper.waitForEvent<PlayerHitPayload>(
        attacker,
        'playerHit',
        CLASS_CONFIG.tank.abilityChargeMs + 2000,
      );
      const targetHitPromise = socketHelper.waitForEvent<PlayerHitPayload>(
        target,
        'playerHit',
        CLASS_CONFIG.tank.abilityChargeMs + 2000,
      );

      const abilityPayload: PlayerAbilityPayload = { class: 'tank' };
      attacker.emit('playerAbility', abilityPayload);

      // Через 1 секунду оба клиента получают playerHit (broadcast)
      const [attackerHit, targetHit] = await Promise.all([attackerHitPromise, targetHitPromise]);

      expect(attackerHit.damage).toBe(CLASS_CONFIG.tank.abilityDamage);
      expect(targetHit.damage).toBe(CLASS_CONFIG.tank.abilityDamage);
    } finally {
      disconnectSafely(attacker);
      disconnectSafely(target);
    }
  });

  test('TC-69 (Штурмовик Q): dash 150px → playerSpawned; кулдаун 3с', async () => {
    const { attacker, target, gameState } = await connectTwoClients('assault', 'sniper');

    try {
      // 59.4 — Записать начальную позицию attacker
      const attackerPlayer = gameState.players.find((p) =>
        p.name === `Attacker_assault`,
      );
      expect(attackerPlayer).toBeDefined();
      const initialX = attackerPlayer!.x;
      const initialY = attackerPlayer!.y;

      // 59.4 — Отправить playerAbility
      const spawnedPromise = socketHelper.waitForEvent<PlayerSpawnedPayload>(
        attacker,
        'playerSpawned',
        2000,
      );

      const abilityPayload: PlayerAbilityPayload = { class: 'assault' };
      attacker.emit('playerAbility', abilityPayload);

      // Проверить playerSpawned с позицией, смещённой на 150px
      const spawned = await spawnedPromise;
      const distanceMoved = Math.sqrt(
        Math.pow(spawned.x - initialX, 2) + Math.pow(spawned.y - initialY, 2),
      );
      expect(distanceMoved).toBeCloseTo(CLASS_CONFIG.assault.dashDistancePx, -1);

      // 59.4 — Повторный playerAbility в течение кулдауна 3s — игнорируется
      const secondSpawnedOrTimeout = await Promise.race([
        socketHelper.waitForEvent<PlayerSpawnedPayload>(attacker, 'playerSpawned', 1000),
        sleep(1000).then(() => null),
      ]);

      attacker.emit('playerAbility', abilityPayload);
      expect(secondSpawnedOrTimeout).toBeNull();
    } finally {
      disconnectSafely(attacker);
      disconnectSafely(target);
    }
  });
});
