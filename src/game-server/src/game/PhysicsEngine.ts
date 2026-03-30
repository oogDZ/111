// PhysicsEngine — серверная физика: перемещение снарядов, коллизии AABB + circle,
// урон при попадании, фиксация смертей.
// SSOT: Design SVC-2 § 4, § 5, § 9 | Issue #17 (TASK-19)

import type { Projectile } from "@shared/game";
import { PLAYER_RADIUS } from "./ClassConfig";
import type { Wall } from "./MapConfig";
import { MAP_WIDTH, MAP_HEIGHT } from "./MapConfig";
import type { GameState, PlayerState } from "./GameState";

// ---------------------------------------------------------------------------
// HitResult — результат попадания снаряда в игрока за один тик
// ---------------------------------------------------------------------------

export interface HitResult {
  projectileId: string;
  victimId: string;
  attackerId: string;
  damage: number;
}

// ---------------------------------------------------------------------------
// Вспомогательные типы
// ---------------------------------------------------------------------------

interface Vec2 {
  x: number;
  y: number;
}

// ---------------------------------------------------------------------------
// moveProjectiles — обновить позиции снарядов за один тик
//
// Перемещает каждый снаряд на (cos(angle)*speed*dt, sin(angle)*speed*dt).
// Снаряды, вышедшие за границы карты, удаляются из gameState.
//
// Примечание: `speed` хранится в Projectile как server-internal поле
// (не в shared-типе). PhysicsEngine читает его безопасно через приведение.
// ---------------------------------------------------------------------------

export function moveProjectiles(
  gameState: GameState,
  dt: number,
): void {
  for (const proj of gameState.getAllProjectiles()) {
    const serverProj = proj as ProjectileWithSpeed;
    serverProj.x += Math.cos(serverProj.angle) * serverProj.speed * dt;
    serverProj.y += Math.sin(serverProj.angle) * serverProj.speed * dt;

    const outOfBounds =
      serverProj.x < 0 ||
      serverProj.x > MAP_WIDTH ||
      serverProj.y < 0 ||
      serverProj.y > MAP_HEIGHT;

    if (outOfBounds) {
      gameState.removeProjectile(serverProj.id);
    }
  }
}

// ---------------------------------------------------------------------------
// checkProjectileWallCollision — AABB: снаряд в пределах прямоугольника стены
// ---------------------------------------------------------------------------

export function checkProjectileWallCollision(
  projectile: Projectile,
  wall: Wall,
): boolean {
  return (
    projectile.x >= wall.x &&
    projectile.x <= wall.x + wall.width &&
    projectile.y >= wall.y &&
    projectile.y <= wall.y + wall.height
  );
}

// ---------------------------------------------------------------------------
// checkProjectilePlayerCollision — circle: расстояние <= PLAYER_RADIUS
// Снаряд владельца не засчитывается (ownerId === player.id)
// ---------------------------------------------------------------------------

export function checkProjectilePlayerCollision(
  projectile: Projectile,
  player: PlayerState,
): boolean {
  if (projectile.ownerId === player.id) {
    return false;
  }

  const dx = projectile.x - player.x;
  const dy = projectile.y - player.y;
  const distSq = dx * dx + dy * dy;

  return distSq <= PLAYER_RADIUS * PLAYER_RADIUS;
}

// ---------------------------------------------------------------------------
// processTick — один физический тик: переместить снаряды, проверить коллизии
//
// Порядок:
// 1. moveProjectiles — обновить позиции
// 2. Для каждого снаряда:
//    a. Коллизия со стенами → удалить снаряд, урон не начисляется
//    b. Коллизия с живыми игроками → добавить HitResult, удалить снаряд
//
// Возвращает список HitResult[] для обработки в TickLoop
// ---------------------------------------------------------------------------

export function processTick(
  gameState: GameState,
  walls: Wall[],
  dt: number,
): HitResult[] {
  moveProjectiles(gameState, dt);

  const hits: HitResult[] = [];
  const toRemove: string[] = [];

  for (const proj of gameState.getAllProjectiles()) {
    // Уже помечен для удаления в этом тике
    if (toRemove.includes(proj.id)) {
      continue;
    }

    // a. Коллизия со стеной
    let hitWall = false;
    for (const wall of walls) {
      if (checkProjectileWallCollision(proj, wall)) {
        hitWall = true;
        break;
      }
    }

    if (hitWall) {
      toRemove.push(proj.id);
      continue;
    }

    // b. Коллизия с игроком
    for (const player of gameState.getAllPlayers()) {
      if (!player.alive) {
        continue;
      }

      if (checkProjectilePlayerCollision(proj, player)) {
        const serverProj = proj as ProjectileWithSpeed;
        hits.push({
          projectileId: proj.id,
          victimId: player.id,
          attackerId: proj.ownerId,
          damage: serverProj.damage,
        });
        toRemove.push(proj.id);
        break; // один снаряд — одно попадание
      }
    }
  }

  for (const id of toRemove) {
    gameState.removeProjectile(id);
  }

  return hits;
}

// ---------------------------------------------------------------------------
// checkDashCollision — проверить, не проходит ли dash сквозь стену.
//
// Алгоритм: для каждого отрезка стены (4 стороны AABB) проверяем пересечение
// с отрезком fromPos → toPos методом параметрического пересечения.
// При обнаружении коллизии возвращает скорректированную позицию (на границе).
// ---------------------------------------------------------------------------

export function checkDashCollision(
  fromPos: Vec2,
  toPos: Vec2,
  walls: Wall[],
): Vec2 {
  let result: Vec2 = { x: toPos.x, y: toPos.y };
  let minT = 1.0; // параметр вдоль отрезка from→to (0=start, 1=end)

  const dx = toPos.x - fromPos.x;
  const dy = toPos.y - fromPos.y;

  for (const wall of walls) {
    // Четыре стороны AABB стены: left, right, top, bottom
    const segments: [Vec2, Vec2][] = [
      // левая сторона: x=wall.x, y∈[wall.y, wall.y+wall.height]
      [
        { x: wall.x, y: wall.y },
        { x: wall.x, y: wall.y + wall.height },
      ],
      // правая сторона
      [
        { x: wall.x + wall.width, y: wall.y },
        { x: wall.x + wall.width, y: wall.y + wall.height },
      ],
      // верхняя сторона
      [
        { x: wall.x, y: wall.y },
        { x: wall.x + wall.width, y: wall.y },
      ],
      // нижняя сторона
      [
        { x: wall.x, y: wall.y + wall.height },
        { x: wall.x + wall.width, y: wall.y + wall.height },
      ],
    ];

    for (const [segA, segB] of segments) {
      const t = segmentIntersectT(fromPos, dx, dy, segA, segB);
      if (t !== null && t < minT) {
        minT = t;
      }
    }
  }

  if (minT < 1.0) {
    // Немного отступить от границы, чтобы не "застрять" в стене
    const safeT = Math.max(0, minT - 0.01);
    result = {
      x: fromPos.x + dx * safeT,
      y: fromPos.y + dy * safeT,
    };
  }

  return result;
}

// ---------------------------------------------------------------------------
// Вспомогательная функция: параметр t пересечения луча с отрезком
//
// Луч: P = fromPos + t * (dx, dy), t∈[0,1]
// Отрезок: Q = segA + s * (segB - segA), s∈[0,1]
//
// Возвращает t при пересечении или null
// ---------------------------------------------------------------------------

function segmentIntersectT(
  from: Vec2,
  dx: number,
  dy: number,
  segA: Vec2,
  segB: Vec2,
): number | null {
  const ex = segB.x - segA.x;
  const ey = segB.y - segA.y;

  const denom = dx * ey - dy * ex;

  // Параллельные линии
  if (Math.abs(denom) < 1e-10) {
    return null;
  }

  const fx = segA.x - from.x;
  const fy = segA.y - from.y;

  const t = (fx * ey - fy * ex) / denom;
  const s = (fx * dy - fy * dx) / denom;

  if (t >= 0 && t <= 1 && s >= 0 && s <= 1) {
    return t;
  }

  return null;
}

// ---------------------------------------------------------------------------
// ProjectileWithSpeed — расширение shared-типа Projectile со speed и damage
// (хранится только на сервере, не передаётся клиенту)
// ---------------------------------------------------------------------------

export interface ProjectileWithSpeed extends Projectile {
  speed: number;
  damage: number;
}
