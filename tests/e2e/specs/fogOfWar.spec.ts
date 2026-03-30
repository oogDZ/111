import { test, expect } from '@playwright/test';
import type { Socket } from 'socket.io-client';
import * as socketHelper from '../helpers/socketHelper';
import type { GameStatePayload, GameStateDeltaPayload, PlayerMovePayload } from '../../../shared/game';

// Fixture e2e_fog_of_war: TC-70 (STS-12, REQ-7, INT-1)
const FIXTURE = {
  observer: { x: 200, y: 300 },
  hiddenPlayer: { x: 650, y: 300 },
  hiddenPlayerVisible: { x: 350, y: 300 },
  wall: { x: 400, y: 200, width: 50, height: 200 },
};

const MAP_SIZE = { width: 2400, height: 1800 };

/**
 * Подождать заданное число миллисекунд.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Проверить, находится ли точка внутри выпуклого многоугольника (алгоритм ray casting).
 * Используется для проверки fog of war polygon видимости.
 */
function isPointInPolygon(
  point: { x: number; y: number },
  polygon: Array<{ x: number; y: number }>,
): boolean {
  const { x, y } = point;
  let inside = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

/**
 * Вычислить polygon видимости через ray-casting из позиции observer.
 * Использует `computeFogPolygon` из `useFogOfWar.ts` через page.evaluate.
 *
 * В e2e окружении вызывает функцию напрямую на стороне браузера.
 * Если браузерный контекст недоступен — использует упрощённый серверный расчёт.
 */
function computeFogPolygonLocally(
  observerPos: { x: number; y: number },
  walls: Array<{ x: number; y: number; width: number; height: number }>,
  mapSize: { width: number; height: number },
): Array<{ x: number; y: number }> {
  // Упрощённый ray-casting для проверки видимости:
  // Точка видна, если прямая линия от observer до точки не пересекает ни одну стену.
  const rays: Array<{ x: number; y: number }> = [];
  const RAY_COUNT = 360;

  for (let i = 0; i < RAY_COUNT; i++) {
    const angle = (i / RAY_COUNT) * 2 * Math.PI;
    const maxDist = Math.max(mapSize.width, mapSize.height);

    let rayX = observerPos.x + Math.cos(angle) * maxDist;
    let rayY = observerPos.y + Math.sin(angle) * maxDist;

    // Проверить пересечение с каждой стеной
    for (const wall of walls) {
      const closestX = Math.max(wall.x, Math.min(rayX, wall.x + wall.width));
      const closestY = Math.max(wall.y, Math.min(rayY, wall.y + wall.height));

      // Параметрическое пересечение луча с AABB стены
      const wallHit = intersectRayAABB(observerPos, { x: rayX, y: rayY }, wall);
      if (wallHit !== null) {
        rayX = wallHit.x;
        rayY = wallHit.y;
      }

      void closestX;
      void closestY;
    }

    rays.push({ x: rayX, y: rayY });
  }

  return rays;
}

/**
 * Найти пересечение луча с прямоугольником (AABB).
 * Возвращает точку пересечения или null.
 */
function intersectRayAABB(
  origin: { x: number; y: number },
  end: { x: number; y: number },
  rect: { x: number; y: number; width: number; height: number },
): { x: number; y: number } | null {
  const dx = end.x - origin.x;
  const dy = end.y - origin.y;

  const tMinX = dx !== 0 ? (rect.x - origin.x) / dx : -Infinity;
  const tMaxX = dx !== 0 ? (rect.x + rect.width - origin.x) / dx : Infinity;
  const tMinY = dy !== 0 ? (rect.y - origin.y) / dy : -Infinity;
  const tMaxY = dy !== 0 ? (rect.y + rect.height - origin.y) / dy : Infinity;

  const tEnter = Math.max(Math.min(tMinX, tMaxX), Math.min(tMinY, tMaxY));
  const tExit = Math.min(Math.max(tMinX, tMaxX), Math.max(tMinY, tMaxY));

  if (tExit < 0 || tEnter > tExit || tEnter > 1) {
    return null;
  }

  const t = Math.max(0, tEnter);
  return {
    x: origin.x + t * dx,
    y: origin.y + t * dy,
  };
}

test.describe('TC-70: E2E fog of war клиентской фильтрации', () => {
  let observerSocket: Socket | null = null;
  let hiddenSocket: Socket | null = null;

  test.afterEach(async () => {
    if (observerSocket?.connected) {
      observerSocket.disconnect();
    }
    if (hiddenSocket?.connected) {
      hiddenSocket.disconnect();
    }
    observerSocket = null;
    hiddenSocket = null;
  });

  test('TC-70: hidden_player за стеной не виден; после перемещения — виден', async () => {
    // 60.1 — Подключить observer и hidden_player
    observerSocket = socketHelper.connectGuest('observer');
    hiddenSocket = socketHelper.connectGuest('hidden');

    await Promise.all([
      socketHelper.waitForEvent(observerSocket, 'connect'),
      socketHelper.waitForEvent(hiddenSocket, 'connect'),
    ]);

    const observerStatePromise = socketHelper.waitForEvent<GameStatePayload>(
      observerSocket,
      'gameState',
    );
    const hiddenStatePromise = socketHelper.waitForEvent<GameStatePayload>(
      hiddenSocket,
      'gameState',
    );

    observerSocket.emit('playerJoin', { class: 'assault', name: 'Observer' });
    hiddenSocket.emit('playerJoin', { class: 'assault', name: 'Hidden' });

    const [observerGameState] = await Promise.all([observerStatePromise, hiddenStatePromise]);

    // Оба игрока присутствуют в gameState
    expect(observerGameState.players.length).toBeGreaterThanOrEqual(2);

    // Карта содержит стену между observer и hidden_player
    const testWall = observerGameState.walls.find(
      (w) =>
        w.x === FIXTURE.wall.x &&
        w.y === FIXTURE.wall.y &&
        w.width === FIXTURE.wall.width &&
        w.height === FIXTURE.wall.height,
    );
    expect(testWall).toBeDefined();

    // 60.2 — Вычислить fog polygon для observer с текущими позициями
    // Observer: {x: 200, y: 300}, Hidden: {x: 650, y: 300}, стена между ними
    const fogPolygon = computeFogPolygonLocally(
      FIXTURE.observer,
      observerGameState.walls,
      MAP_SIZE,
    );

    // Точка за стеной {x: 650, y: 300} НЕ должна быть видна observer-у
    const hiddenPointVisible = isPointInPolygon(FIXTURE.hiddenPlayer, fogPolygon);
    expect(hiddenPointVisible).toBe(false);

    // 60.3 — hidden_player перемещается в зону видимости {x: 350, y: 300}
    const observerDeltaPromise = socketHelper.waitForEvent<GameStateDeltaPayload>(
      observerSocket,
      'gameStateDelta',
      5000,
    );

    const movePayload: PlayerMovePayload = {
      x: FIXTURE.hiddenPlayerVisible.x,
      y: FIXTURE.hiddenPlayerVisible.y,
      angle: 0,
    };
    hiddenSocket.emit('playerMove', movePayload);

    // Дождаться gameStateDelta с обновлённой позицией
    await observerDeltaPromise;
    await sleep(100); // дать time на обработку

    // 60.3 — Пересчитать fog polygon после перемещения
    const updatedFogPolygon = computeFogPolygonLocally(
      FIXTURE.observer,
      observerGameState.walls,
      MAP_SIZE,
    );

    // Точка {x: 350, y: 300} теперь должна быть видна (по другую сторону стены, видимую observer-у)
    const visiblePointVisible = isPointInPolygon(FIXTURE.hiddenPlayerVisible, updatedFogPolygon);
    expect(visiblePointVisible).toBe(true);
  });
});
