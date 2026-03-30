// Unit-тесты для ClassConfig и MapConfig
// TC-30: HP по классу после playerRespawn
// TC-31: Скорости классов
// TC-25: Снайперский снаряд — abilityDamage и projectileSpeed

import { CLASS_CONFIG, PLAYER_RADIUS } from "../../src/game/ClassConfig";
import {
  MAP_WIDTH,
  MAP_HEIGHT,
  WALLS,
  SPAWN_POINTS,
  getSpawnPoint,
} from "../../src/game/MapConfig";

// ---------------------------------------------------------------------------
// TC-31: Скорости классов
// ---------------------------------------------------------------------------

describe("TC-31 — CLASS_CONFIG speeds", () => {
  it("sniper speed === 4", () => {
    expect(CLASS_CONFIG.sniper.speed).toBe(4);
  });

  it("tank speed === 3", () => {
    expect(CLASS_CONFIG.tank.speed).toBe(3);
  });

  it("assault speed === 4.8", () => {
    expect(CLASS_CONFIG.assault.speed).toBe(4.8);
  });
});

// ---------------------------------------------------------------------------
// TC-30: HP по классам (используется при playerRespawn — берётся maxHp)
// ---------------------------------------------------------------------------

describe("TC-30 — HP по классу (maxHp)", () => {
  it("sniper maxHp === 100", () => {
    expect(CLASS_CONFIG.sniper.maxHp).toBe(100);
  });

  it("tank maxHp === 200", () => {
    expect(CLASS_CONFIG.tank.maxHp).toBe(200);
  });

  it("assault maxHp === 100", () => {
    expect(CLASS_CONFIG.assault.maxHp).toBe(100);
  });

  it("hp === maxHp (начальные значения)", () => {
    expect(CLASS_CONFIG.sniper.hp).toBe(CLASS_CONFIG.sniper.maxHp);
    expect(CLASS_CONFIG.tank.hp).toBe(CLASS_CONFIG.tank.maxHp);
    expect(CLASS_CONFIG.assault.hp).toBe(CLASS_CONFIG.assault.maxHp);
  });
});

// ---------------------------------------------------------------------------
// TC-25: Снайперский снаряд — abilityDamage и projectileSpeed
// ---------------------------------------------------------------------------

describe("TC-25 — Снайперский снаряд", () => {
  it("abilityDamage === 20", () => {
    expect(CLASS_CONFIG.sniper.abilityDamage).toBe(20);
  });

  it("projectileSpeed === 56", () => {
    expect(CLASS_CONFIG.sniper.projectileSpeed).toBe(56);
  });
});

// ---------------------------------------------------------------------------
// PLAYER_RADIUS
// ---------------------------------------------------------------------------

describe("PLAYER_RADIUS", () => {
  it("equals 16", () => {
    expect(PLAYER_RADIUS).toBe(16);
  });
});

// ---------------------------------------------------------------------------
// MapConfig — структурные проверки
// ---------------------------------------------------------------------------

describe("MapConfig — структура", () => {
  it("MAP_WIDTH === 2400", () => {
    expect(MAP_WIDTH).toBe(2400);
  });

  it("MAP_HEIGHT === 1800", () => {
    expect(MAP_HEIGHT).toBe(1800);
  });

  it("WALLS содержит ровно 10 элементов", () => {
    expect(WALLS).toHaveLength(10);
  });

  it("каждая стена имеет поля x, y, width, height (числа)", () => {
    for (const wall of WALLS) {
      expect(typeof wall.x).toBe("number");
      expect(typeof wall.y).toBe("number");
      expect(typeof wall.width).toBe("number");
      expect(typeof wall.height).toBe("number");
    }
  });

  it("SPAWN_POINTS содержит не менее 4 точек", () => {
    expect(SPAWN_POINTS.length).toBeGreaterThanOrEqual(4);
  });
});

// ---------------------------------------------------------------------------
// getSpawnPoint — выбор оптимальной точки спавна
// ---------------------------------------------------------------------------

describe("getSpawnPoint", () => {
  it("при отсутствии игроков возвращает первую точку", () => {
    const point = getSpawnPoint([]);
    expect(point).toEqual(SPAWN_POINTS[0]);
  });

  it("возвращает точку, максимально удалённую от одного игрока", () => {
    // Игрок стоит в первой spawn-точке — должна вернуться другая
    const player = { x: SPAWN_POINTS[0]!.x, y: SPAWN_POINTS[0]!.y };
    const point = getSpawnPoint([player]);
    // Результат не должен совпадать с позицией игрока (есть более дальняя точка)
    const distToPlayer = Math.sqrt(
      (point.x - player.x) ** 2 + (point.y - player.y) ** 2,
    );
    expect(distToPlayer).toBeGreaterThan(0);
  });

  it("возвращает объект с полями x и y", () => {
    const point = getSpawnPoint([{ x: 100, y: 100 }]);
    expect(typeof point.x).toBe("number");
    expect(typeof point.y).toBe("number");
  });
});
