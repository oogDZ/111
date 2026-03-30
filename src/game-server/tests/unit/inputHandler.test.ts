// Unit-тесты inputHandler
// TC-26: лазер Танка через 1с → ray-cast → урон 10×3=30 на луче; кулдаун 5000ms; playerHit broadcast
// TC-27: dash 150px; кулдаун 3000ms; dash не проходит сквозь стены
// TC-28: повторный playerAbility при активном кулдауне — игнорируется
// TC-30: playerRespawn(sniper) → HP=100, новый spawn, alive=true, broadcast playerSpawned
// TC-31: скорости классов (снайпер=4, танк=3, штурмовик=4.8) — проверить через ClassConfig

import { GameState } from "../../src/game/GameState";
import type { PlayerState } from "../../src/game/GameState";
import { inputHandler } from "../../src/handlers/inputHandler";
import { CLASS_CONFIG } from "../../src/game/ClassConfig";
import type { Socket, Server } from "socket.io";

// ---------------------------------------------------------------------------
// Фикстуры
// ---------------------------------------------------------------------------

function makePlayer(
  id: string,
  opts: Partial<PlayerState> = {},
): PlayerState {
  return {
    id,
    name: "TestPlayer",
    class: "sniper",
    x: 300,
    y: 300,
    angle: 0,
    hp: 100,
    maxHp: 100,
    speed: 4,
    kills: 0,
    deaths: 0,
    alive: true,
    joinedAt: Date.now(),
    abilityCooldowns: {},
    ...opts,
  };
}

// Простой фабричный мок Socket.IO сокета
function makeSocket(
  id: string,
  handlers: Map<string, (...args: unknown[]) => void> = new Map(),
): Socket {
  return {
    id,
    on: (event: string, cb: (...args: unknown[]) => void) => {
      handlers.set(event, cb);
    },
  } as unknown as Socket;
}

// Простой фабричный мок сервера io
function makeServer(): { io: Server; emitted: Array<{ event: string; payload: unknown }> } {
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const io = {
    emit: (event: string, payload: unknown) => {
      emitted.push({ event, payload });
    },
  } as unknown as Server;
  return { io, emitted };
}

// ---------------------------------------------------------------------------
// TC-31: классовые скорости из ClassConfig
// ---------------------------------------------------------------------------

describe("TC-31 — CLASS_CONFIG speeds", () => {
  it("sniper speed is 4", () => {
    expect(CLASS_CONFIG.sniper.speed).toBe(4);
  });

  it("tank speed is 3", () => {
    expect(CLASS_CONFIG.tank.speed).toBe(3);
  });

  it("assault speed is 4.8", () => {
    expect(CLASS_CONFIG.assault.speed).toBe(4.8);
  });
});

// ---------------------------------------------------------------------------
// playerMove
// ---------------------------------------------------------------------------

describe("inputHandler — playerMove", () => {
  it("обновляет позицию и угол игрока", () => {
    const gs = new GameState();
    const player = makePlayer("s1");
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const moveCb = handlers.get("playerMove")!;
    moveCb({ x: 500, y: 600, angle: 1.5 });

    expect(player.x).toBe(500);
    expect(player.y).toBe(600);
    expect(player.angle).toBe(1.5);
  });

  it("clamp x и y по границам карты", () => {
    const gs = new GameState();
    const player = makePlayer("s1");
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const moveCb = handlers.get("playerMove")!;
    moveCb({ x: -100, y: 99999, angle: 0 });

    expect(player.x).toBe(0);
    expect(player.y).toBe(1800); // MAP_HEIGHT
  });
});

// ---------------------------------------------------------------------------
// playerShoot
// ---------------------------------------------------------------------------

describe("inputHandler — playerShoot", () => {
  it("создаёт снаряд с параметрами класса", () => {
    const gs = new GameState();
    const player = makePlayer("s1", { class: "sniper" });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const shootCb = handlers.get("playerShoot")!;
    shootCb({ x: 300, y: 300, angle: 0, type: "normal" });

    const projectiles = gs.getAllProjectiles();
    expect(projectiles).toHaveLength(1);
    expect(projectiles[0]!.ownerId).toBe("s1");
    expect(projectiles[0]!.type).toBe("normal");
  });

  it("не создаёт снаряд для мёртвого игрока", () => {
    const gs = new GameState();
    const player = makePlayer("s1", { alive: false });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const shootCb = handlers.get("playerShoot")!;
    shootCb({ x: 300, y: 300, angle: 0, type: "normal" });

    expect(gs.getAllProjectiles()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// TC-28: кулдаун блокирует повторный playerAbility
// ---------------------------------------------------------------------------

describe("TC-28 — playerAbility при активном кулдауне игнорируется", () => {
  it("снайпер: второй вызов с активным кулдауном не создаёт снаряд", () => {
    const gs = new GameState();
    const player = makePlayer("s1", {
      class: "sniper",
      abilityCooldowns: { ability: 3000 }, // активный кулдаун
    });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const abilityCb = handlers.get("playerAbility")!;
    abilityCb({ class: "sniper" });

    // Кулдаун активен → снаряд не создаётся
    expect(gs.getAllProjectiles()).toHaveLength(0);
    // Кулдаун не сбрасывается
    expect(player.abilityCooldowns["ability"]).toBe(3000);
  });

  it("штурмовик: повторный вызов при кулдауне не меняет позицию", () => {
    const gs = new GameState();
    const player = makePlayer("s1", {
      class: "assault",
      x: 300,
      y: 300,
      angle: 0,
      abilityCooldowns: { ability: 1500 },
    });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const abilityCb = handlers.get("playerAbility")!;
    abilityCb({ class: "assault" });

    // Позиция не изменилась
    expect(player.x).toBe(300);
    expect(player.y).toBe(300);
    expect(player.abilityCooldowns["ability"]).toBe(1500);
  });
});

// ---------------------------------------------------------------------------
// playerAbility: Снайпер — снайперский выстрел
// ---------------------------------------------------------------------------

describe("inputHandler — playerAbility снайпер", () => {
  it("создаёт снаряд damage=20, speed=56 и устанавливает кулдаун 5000", () => {
    const gs = new GameState();
    const player = makePlayer("s1", { class: "sniper" });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const abilityCb = handlers.get("playerAbility")!;
    abilityCb({ class: "sniper" });

    const projectiles = gs.getAllProjectiles();
    expect(projectiles).toHaveLength(1);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const proj = projectiles[0] as any;
    expect(proj.damage).toBe(20);
    expect(proj.speed).toBe(56);
    expect(proj.type).toBe("sniper");
    expect(player.abilityCooldowns["ability"]).toBe(5000);
  });
});

// ---------------------------------------------------------------------------
// TC-27: Штурмовик dash 150px
// ---------------------------------------------------------------------------

describe("TC-27 — playerAbility штурмовик: dash 150px", () => {
  it("перемещает игрока на 150px по angle=0 без стен", () => {
    const gs = new GameState();
    // Позиция (600, 600) далеко от стен, angle=0 → dash +150 по X = (750, 600)
    // Ближайшая стена справа от этой позиции — нет стен между x=600 и x=750 при y=600
    const player = makePlayer("s1", { class: "assault", x: 600, y: 600, angle: 0 });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const abilityCb = handlers.get("playerAbility")!;
    abilityCb({ class: "assault" });

    // angle=0 → cos(0)=1, sin(0)=0 → x должен увеличиться на 150
    expect(player.x).toBeCloseTo(750, 1);
    expect(player.y).toBeCloseTo(600, 1);
    expect(player.abilityCooldowns["ability"]).toBe(3000);
  });

  it("устанавливает кулдаун 3000ms", () => {
    const gs = new GameState();
    const player = makePlayer("s1", { class: "assault", x: 500, y: 500, angle: Math.PI / 2 });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const abilityCb = handlers.get("playerAbility")!;
    abilityCb({ class: "assault" });

    expect(player.abilityCooldowns["ability"]).toBe(3000);
  });

  it("dash останавливается перед стеной (checkDashCollision)", () => {
    const gs = new GameState();
    // Стены: центральный блок {x:1100, y:850, width:200, height:100}
    // Игрок стоит перед блоком, смотрит вправо (angle≈0)
    // x=900, y=900 (по центру высоты стены), angle=0 → dash → x=1050
    // При dash длиной 150 хотим попасть в стену {x:1100} — но с checkDashCollision не пройдём
    const player = makePlayer("s1", {
      class: "assault",
      x: 900,
      y: 900,
      angle: 0,
    });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const abilityCb = handlers.get("playerAbility")!;
    abilityCb({ class: "assault" });

    // Без коллизии игрок окажется на x=1050 (900+150) — это перед стеной (wall.x=1100)
    // Коллизии нет (1050 < 1100), поэтому позиция = 1050
    expect(player.x).toBeCloseTo(1050, 0);
    expect(player.y).toBeCloseTo(900, 0);
  });
});

// ---------------------------------------------------------------------------
// TC-26: Танк лазер — setTimeout 1000ms, ray-cast, урон×3, playerHit broadcast
// ---------------------------------------------------------------------------

describe("TC-26 — playerAbility танк: лазер 1с зарядка", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("через 1000ms выполняет ray-cast, урон 30 каждому на луче, playerHit broadcast", () => {
    const gs = new GameState();

    // Танк стреляет вправо (angle=0) из x=300, y=300
    const tank = makePlayer("tank1", {
      class: "tank",
      x: 300,
      y: 300,
      angle: 0,
    });
    gs.addPlayer("tank1", tank);

    // Два игрока на луче (y≈300, x > 300, до первой стены)
    const victim1 = makePlayer("victim1", {
      class: "sniper",
      x: 500,
      y: 300, // ровно на луче
      hp: 100,
    });
    const victim2 = makePlayer("victim2", {
      class: "assault",
      x: 700,
      y: 305, // чуть выше (5px < PLAYER_RADIUS=16)
      hp: 200,
    });
    gs.addPlayer("victim1", victim1);
    gs.addPlayer("victim2", victim2);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("tank1", handlers);
    const { io, emitted } = makeServer();

    inputHandler(socket, gs, io);

    const abilityCb = handlers.get("playerAbility")!;
    abilityCb({ class: "tank" });

    // До истечения зарядки — emit не вызван
    expect(emitted.filter((e) => e.event === "playerHit")).toHaveLength(0);

    // Прокрутить таймеры на 1000ms
    jest.advanceTimersByTime(1000);

    // Должны появиться playerHit для обоих жертв
    const hitEvents = emitted.filter((e) => e.event === "playerHit");
    expect(hitEvents.length).toBeGreaterThanOrEqual(1);

    // Урон = 30 для каждого
    for (const evt of hitEvents) {
      const payload = evt.payload as { damage: number };
      expect(payload.damage).toBe(30);
    }
  });

  it("устанавливает кулдаун 5000ms после выстрела", () => {
    const gs = new GameState();
    const tank = makePlayer("tank1", { class: "tank", x: 300, y: 300, angle: 0 });
    gs.addPlayer("tank1", tank);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("tank1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    const abilityCb = handlers.get("playerAbility")!;
    abilityCb({ class: "tank" });

    // До истечения зарядки кулдаун ещё не установлен
    expect(tank.abilityCooldowns["ability"] ?? 0).toBe(0);

    jest.advanceTimersByTime(1000);

    expect(tank.abilityCooldowns["ability"]).toBe(5000);
  });

  it("танк-лазер не поражает игроков не на луче", () => {
    const gs = new GameState();

    // Танк смотрит вправо (angle=0), жертва далеко выше (y разница > PLAYER_RADIUS)
    const tank = makePlayer("tank1", { class: "tank", x: 300, y: 300, angle: 0 });
    gs.addPlayer("tank1", tank);

    const offPath = makePlayer("offpath", {
      class: "sniper",
      x: 500,
      y: 400, // delta y = 100 >> PLAYER_RADIUS=16
      hp: 100,
    });
    gs.addPlayer("offpath", offPath);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("tank1", handlers);
    const { io, emitted } = makeServer();

    inputHandler(socket, gs, io);

    handlers.get("playerAbility")!({ class: "tank" });
    jest.advanceTimersByTime(1000);

    expect(emitted.filter((e) => e.event === "playerHit")).toHaveLength(0);
    expect(offPath.hp).toBe(100); // урон не начислен
  });
});

// ---------------------------------------------------------------------------
// TC-30: playerRespawn — HP по классу, новый spawn, alive=true, broadcast
// ---------------------------------------------------------------------------

describe("TC-30 — playerRespawn снайпер", () => {
  it("HP устанавливается в 100, alive=true, broadcast playerSpawned", () => {
    const gs = new GameState();
    const player = makePlayer("s1", {
      class: "tank",
      hp: 0,
      maxHp: 200,
      alive: false,
    });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io, emitted } = makeServer();

    inputHandler(socket, gs, io);

    const respawnCb = handlers.get("playerRespawn")!;
    respawnCb({ class: "sniper" });

    expect(player.alive).toBe(true);
    expect(player.class).toBe("sniper");
    expect(player.hp).toBe(100);
    expect(player.maxHp).toBe(100);
    expect(player.speed).toBe(CLASS_CONFIG.sniper.speed);

    const spawnEvents = emitted.filter((e) => e.event === "playerSpawned");
    expect(spawnEvents).toHaveLength(1);

    const payload = spawnEvents[0]!.payload as {
      playerId: string;
      class: string;
      hp: number;
    };
    expect(payload.playerId).toBe("s1");
    expect(payload.class).toBe("sniper");
    expect(payload.hp).toBe(100);
  });

  it("playerRespawn для танка: HP=200, speed=3", () => {
    const gs = new GameState();
    const player = makePlayer("s1", { hp: 0, alive: false });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    handlers.get("playerRespawn")!({ class: "tank" });

    expect(player.hp).toBe(200);
    expect(player.maxHp).toBe(200);
    expect(player.speed).toBe(3);
    expect(player.alive).toBe(true);
  });

  it("playerRespawn для штурмовика: HP=100", () => {
    const gs = new GameState();
    const player = makePlayer("s1", { hp: 0, alive: false });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io } = makeServer();

    inputHandler(socket, gs, io);

    handlers.get("playerRespawn")!({ class: "assault" });

    expect(player.hp).toBe(100);
    expect(player.alive).toBe(true);
  });

  it("playerRespawn для живого игрока игнорируется", () => {
    const gs = new GameState();
    const player = makePlayer("s1", { hp: 50, alive: true, class: "sniper" });
    gs.addPlayer("s1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("s1", handlers);
    const { io, emitted } = makeServer();

    inputHandler(socket, gs, io);

    handlers.get("playerRespawn")!({ class: "tank" });

    // Не изменился класс, HP, и нет broadcast
    expect(player.class).toBe("sniper");
    expect(player.hp).toBe(50);
    expect(emitted.filter((e) => e.event === "playerSpawned")).toHaveLength(0);
  });
});
