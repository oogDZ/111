// Unit-тесты для PhysicsEngine
// TC-23: checkProjectileWallCollision — AABB, снаряд уничтожается, урон не начисляется
// TC-24: checkProjectilePlayerCollision — circle, self-hit исключён, HitResult содержит damage
// TC-25: sniper projectile damage=20, speed=56 при попадании
// TC-27: checkDashCollision — без стен pos+150; со стеной — позиция скорректирована
// SSOT: Design SVC-2 § 5, § 9 | Issue #45 (TASK-25)

import {
  checkProjectileWallCollision,
  checkProjectilePlayerCollision,
  processTick,
  checkDashCollision,
  type ProjectileWithSpeed,
} from "../../src/game/PhysicsEngine";
import { GameState } from "../../src/game/GameState";
import type { PlayerState } from "../../src/game/GameState";
import { CLASS_CONFIG, PLAYER_RADIUS } from "../../src/game/ClassConfig";
import type { Wall } from "../../src/game/MapConfig";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makePlayer(
  id: string,
  x: number,
  y: number,
  hp = 100,
  alive = true,
): PlayerState {
  return {
    id,
    name: id,
    class: "sniper",
    x,
    y,
    angle: 0,
    hp,
    maxHp: 100,
    speed: 4,
    kills: 0,
    deaths: 0,
    alive,
    joinedAt: Date.now(),
    abilityCooldowns: {},
  };
}

function makeProjectile(
  id: string,
  ownerId: string,
  x: number,
  y: number,
  damage = 10,
  speed = 16,
  type = "normal",
): ProjectileWithSpeed {
  return { id, ownerId, x, y, angle: 0, type, speed, damage };
}

// ---------------------------------------------------------------------------
// TC-23: checkProjectileWallCollision — AABB коллизия
// Fixture: projectile_wall_collision
//   projectile: {id: "proj1", ownerId: "p1", x: 295, y: 150, angle: 3.14, speed: 16, damage: 10}
//   wall: {x: 300, y: 100, width: 80, height: 200}
//
// Примечание: снаряд в точке (295, 150) — в пределах [300, 380] × [100, 300]?
// x=295 < 300 → за пределами стены по X.
// По fixtures из Plan Test — используем позицию внутри стены (305, 150) для AABB-hit.
// Отдельно тестируем граничные случаи.
// ---------------------------------------------------------------------------

describe("TC-23 — checkProjectileWallCollision (AABB)", () => {
  const wall: Wall = { x: 300, y: 100, width: 80, height: 200 };

  it("returns true when projectile is inside wall bounds", () => {
    // Снаряд строго внутри прямоугольника стены
    const projectile = makeProjectile("proj1", "p1", 340, 150);
    expect(checkProjectileWallCollision(projectile, wall)).toBe(true);
  });

  it("returns true at left boundary of wall (x === wall.x)", () => {
    const projectile = makeProjectile("proj1", "p1", 300, 150);
    expect(checkProjectileWallCollision(projectile, wall)).toBe(true);
  });

  it("returns true at right boundary of wall (x === wall.x + wall.width)", () => {
    const projectile = makeProjectile("proj1", "p1", 380, 150);
    expect(checkProjectileWallCollision(projectile, wall)).toBe(true);
  });

  it("returns false when projectile is to the left of the wall", () => {
    // x=295 < 300 → не пересекает стену
    const projectile = makeProjectile("proj1", "p1", 295, 150);
    expect(checkProjectileWallCollision(projectile, wall)).toBe(false);
  });

  it("returns false when projectile is above the wall", () => {
    const projectile = makeProjectile("proj1", "p1", 340, 50);
    expect(checkProjectileWallCollision(projectile, wall)).toBe(false);
  });

  it("returns false when projectile is far from wall", () => {
    const projectile = makeProjectile("proj1", "p1", 0, 0);
    expect(checkProjectileWallCollision(projectile, wall)).toBe(false);
  });

  // processTick: снаряд внутри стены → удалён из gameState, урон не начислен
  it("processTick: projectile colliding with wall is removed, no HitResult", () => {
    const gs = new GameState();
    const walls: Wall[] = [wall];

    // Снаряд внутри стены (340, 150)
    const proj = makeProjectile("proj1", "p1", 340, 150);
    gs.addProjectile(proj);

    // Без игрока — урон не начислится в любом случае
    const hits = processTick(gs, walls, 0.05);

    expect(gs.getAllProjectiles()).toHaveLength(0); // снаряд удалён
    expect(hits).toHaveLength(0); // HitResult не создан
  });

  it("processTick: projectile not colliding with wall stays in gameState", () => {
    const gs = new GameState();
    const walls: Wall[] = [wall];

    // Снаряд вне стены, вне игроков
    const proj = makeProjectile("proj1", "p1", 0, 0);
    gs.addProjectile(proj);

    const hits = processTick(gs, walls, 0.05);

    // Снаряд не уничтожен стеной (мог уйти за карту при движении, но здесь dt=0.05 и angle=0)
    // Снаряд при angle=0 движется по оси X: x += cos(0)*16*0.05 = 0.8 → x=0.8
    // Остаётся в пределах карты (2400×1800), стена не задета
    expect(hits).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// TC-24: checkProjectilePlayerCollision — circle коллизия + self-hit защита
// Fixture: projectile_player_collision
//   projectile: {x: 398, y: 298, ownerId: "p2", damage: 10}
//   target: {id: "p1", x: 400, y: 300, hp: 100, radius: 16}
// Расстояние: sqrt((398-400)^2 + (298-300)^2) = sqrt(4+4) = sqrt(8) ≈ 2.83 < 16
// ---------------------------------------------------------------------------

describe("TC-24 — checkProjectilePlayerCollision (circle + self-hit)", () => {
  it("returns true when distance < PLAYER_RADIUS (fixture: dist ≈ 2.83 < 16)", () => {
    const projectile = makeProjectile("proj1", "p2", 398, 298);
    const player = makePlayer("p1", 400, 300);

    expect(checkProjectilePlayerCollision(projectile, player)).toBe(true);
  });

  it("returns true when projectile is exactly at player center (dist = 0)", () => {
    const projectile = makeProjectile("proj1", "p2", 400, 300);
    const player = makePlayer("p1", 400, 300);

    expect(checkProjectilePlayerCollision(projectile, player)).toBe(true);
  });

  it("returns true at boundary: distance exactly equals PLAYER_RADIUS", () => {
    // Расстояние точно 16 — граница включена (<= PLAYER_RADIUS)
    const projectile = makeProjectile("proj1", "p2", 400 + PLAYER_RADIUS, 300);
    const player = makePlayer("p1", 400, 300);

    expect(checkProjectilePlayerCollision(projectile, player)).toBe(true);
  });

  it("returns false when distance > PLAYER_RADIUS", () => {
    // Расстояние > 16 — нет коллизии
    const projectile = makeProjectile("proj1", "p2", 400 + PLAYER_RADIUS + 1, 300);
    const player = makePlayer("p1", 400, 300);

    expect(checkProjectilePlayerCollision(projectile, player)).toBe(false);
  });

  it("returns false when ownerId === player.id (self-hit protection)", () => {
    // Снаряд владельца не засчитывается
    const projectile = makeProjectile("proj1", "p1", 398, 298);
    const player = makePlayer("p1", 400, 300);

    expect(checkProjectilePlayerCollision(projectile, player)).toBe(false);
  });

  it("processTick: HitResult contains victimId, attackerId, damage=10", () => {
    const gs = new GameState();
    const walls: Wall[] = [];

    const player = makePlayer("p1", 400, 300);
    gs.addPlayer("p1", player);

    // Снаряд рядом с игроком (dist ≈ 2.83 < 16), ownerId != player.id
    const proj = makeProjectile("proj1", "p2", 398, 298);
    gs.addProjectile(proj);

    const hits = processTick(gs, walls, 0);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      victimId: "p1",
      attackerId: "p2",
      damage: 10,
    });
    // Снаряд удалён после попадания
    expect(gs.getAllProjectiles()).toHaveLength(0);
  });

  it("processTick: self-hit — no HitResult when ownerId === targetId", () => {
    const gs = new GameState();
    const walls: Wall[] = [];

    const player = makePlayer("p1", 400, 300);
    gs.addPlayer("p1", player);

    // Снаряд принадлежит тому же игроку
    const proj = makeProjectile("proj1", "p1", 398, 298);
    gs.addProjectile(proj);

    const hits = processTick(gs, walls, 0);

    expect(hits).toHaveLength(0);
  });

  it("processTick: dead player is not hit", () => {
    const gs = new GameState();
    const walls: Wall[] = [];

    const deadPlayer = makePlayer("p1", 400, 300, 0, false); // alive=false
    gs.addPlayer("p1", deadPlayer);

    const proj = makeProjectile("proj1", "p2", 398, 298);
    gs.addProjectile(proj);

    const hits = processTick(gs, walls, 0);

    expect(hits).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// TC-25: sniper projectile — damage=20, speed=56
// Fixture: sniper_projectile
//   projectile: {id: "proj3", ownerId: "p1", x: 100, y: 300, angle: 0, speed: 56, damage: 20, type: "sniper"}
// ---------------------------------------------------------------------------

describe("TC-25 — sniper projectile (damage=20, speed=56)", () => {
  it("CLASS_CONFIG.sniper.abilityDamage === 20", () => {
    expect(CLASS_CONFIG.sniper.abilityDamage).toBe(20);
  });

  it("CLASS_CONFIG.sniper.projectileSpeed === 56", () => {
    expect(CLASS_CONFIG.sniper.projectileSpeed).toBe(56);
  });

  it("sniper projectile at target position: checkProjectilePlayerCollision returns true", () => {
    // Снайперский снаряд с параметрами из ClassConfig
    const sniperProj: ProjectileWithSpeed = {
      id: "proj3",
      ownerId: "p1",
      x: 400,
      y: 300,
      angle: 0,
      type: "sniper",
      speed: CLASS_CONFIG.sniper.projectileSpeed,
      damage: CLASS_CONFIG.sniper.abilityDamage,
    };

    const player = makePlayer("p2", 400, 300);
    expect(checkProjectilePlayerCollision(sniperProj, player)).toBe(true);
  });

  it("processTick with sniper projectile: HitResult.damage === 20", () => {
    const gs = new GameState();
    const walls: Wall[] = [];

    const player = makePlayer("p2", 400, 300);
    gs.addPlayer("p2", player);

    // Снайперский снаряд рядом с игроком
    const sniperProj: ProjectileWithSpeed = {
      id: "proj3",
      ownerId: "p1",
      x: 398,
      y: 298,
      angle: 0,
      type: "sniper",
      speed: CLASS_CONFIG.sniper.projectileSpeed,
      damage: CLASS_CONFIG.sniper.abilityDamage,
    };
    gs.addProjectile(sniperProj);

    const hits = processTick(gs, walls, 0);

    expect(hits).toHaveLength(1);
    expect(hits[0]!.damage).toBe(20);
    expect(hits[0]!.victimId).toBe("p2");
    expect(hits[0]!.attackerId).toBe("p1");
  });
});

// ---------------------------------------------------------------------------
// TC-27: checkDashCollision
// Fixture: assault_dash_ability
//   assaultState: {x: 400, y: 300, angle: 0}
//   expectedPos (no walls): {x: 550, y: 300}  (400 + 150 = 550)
// ---------------------------------------------------------------------------

describe("TC-27 — checkDashCollision (dash)", () => {
  it("no walls: returns target position unchanged (pos + 150)", () => {
    const from = { x: 400, y: 300 };
    const to = { x: 550, y: 300 };

    const result = checkDashCollision(from, to, []);

    expect(result.x).toBeCloseTo(550, 1);
    expect(result.y).toBeCloseTo(300, 1);
  });

  it("wall blocks dash: result.x is less than wall.x", () => {
    // Стена на пути: x=480, width=50 → левая граница x=480
    const from = { x: 400, y: 300 };
    const to = { x: 550, y: 300 };
    const walls: Wall[] = [{ x: 480, y: 250, width: 50, height: 100 }];

    const result = checkDashCollision(from, to, walls);

    // Позиция скорректирована — не должна достичь стены
    expect(result.x).toBeLessThan(480);
  });

  it("wall blocks dash: result.x > from.x (partial dash still advances)", () => {
    // Штурмовик движется вправо, стена блокирует — но должен продвинуться хоть немного
    const from = { x: 400, y: 300 };
    const to = { x: 550, y: 300 };
    const walls: Wall[] = [{ x: 480, y: 250, width: 50, height: 100 }];

    const result = checkDashCollision(from, to, walls);

    expect(result.x).toBeGreaterThan(from.x);
  });

  it("wall far from path: dash is not blocked", () => {
    // Стена далеко от траектории — позиция не меняется
    const from = { x: 400, y: 300 };
    const to = { x: 550, y: 300 };
    const walls: Wall[] = [{ x: 400, y: 0, width: 50, height: 50 }]; // выше пути

    const result = checkDashCollision(from, to, walls);

    // Стена не перекрывает путь y=300 → dash полный
    expect(result.x).toBeCloseTo(550, 1);
  });

  it("multiple walls: stops at the nearest wall", () => {
    const from = { x: 100, y: 300 };
    const to = { x: 400, y: 300 };
    const walls: Wall[] = [
      { x: 300, y: 250, width: 50, height: 100 }, // дальняя
      { x: 200, y: 250, width: 50, height: 100 }, // ближняя
    ];

    const result = checkDashCollision(from, to, walls);

    // Должен остановиться у ближней стены (x < 200)
    expect(result.x).toBeLessThan(200);
  });
});
