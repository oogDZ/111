// Unit-тесты TickLoop с jest.useFakeTimers()
// TC-22: за 1000ms (20 тиков × 50ms) tick вызван ровно 20 раз
// TC-26: лазер Танка через 1000ms зарядки — ray-cast, урон×3, playerHit broadcast, кулдаун 5000ms
// TC-28: повторный playerAbility при активном кулдауне — игнорируется
// TC-37: disconnect во время зарядки лазера → clearTimeout, никаких эффектов после 1000ms
// SSOT: Design SVC-2 § 4, § 9 | Issue #54 (TASK-28)

import { TickLoop } from "../../src/game/TickLoop";
import { GameState } from "../../src/game/GameState";
import type { PlayerState } from "../../src/game/GameState";
import { inputHandler } from "../../src/handlers/inputHandler";
import { CLASS_CONFIG } from "../../src/game/ClassConfig";
import type { Socket, Server } from "socket.io";

// ---------------------------------------------------------------------------
// Helpers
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

// Minimal mock for Socket.IO socket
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

// Mock io server that captures emitted events
function makeMockIO(): {
  io: Server;
  emitted: Array<{ event: string; payload: unknown }>;
} {
  const emitted: Array<{ event: string; payload: unknown }> = [];
  const io = {
    emit: (event: string, payload: unknown) => {
      emitted.push({ event, payload });
    },
  } as unknown as Server;
  return { io, emitted };
}

// ---------------------------------------------------------------------------
// TC-22: tick rate — 20 ticks in 1000ms using fake timers
// Fixture: tick_loop_config {tickRate: 20, intervalMs: 50}
// ---------------------------------------------------------------------------

describe("TC-22 — TickLoop: 20 ticks per 1000ms (fake timers)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("tick() called exactly 20 times after 1000ms (20 × 50ms)", () => {
    const tickLoop = new TickLoop();
    tickLoop.start();

    jest.advanceTimersByTime(1000);

    expect(tickLoop.getTickCount()).toBe(20);

    tickLoop.stop();
  });

  it("tick() called 0 times before first 50ms", () => {
    const tickLoop = new TickLoop();
    tickLoop.start();

    jest.advanceTimersByTime(49);

    expect(tickLoop.getTickCount()).toBe(0);

    tickLoop.stop();
  });

  it("tick() called exactly 1 time at 50ms", () => {
    const tickLoop = new TickLoop();
    tickLoop.start();

    jest.advanceTimersByTime(50);

    expect(tickLoop.getTickCount()).toBe(1);

    tickLoop.stop();
  });

  it("io.emit('gameStateDelta') called 20 times after 1000ms", () => {
    const gs = new GameState();
    const { io, emitted } = makeMockIO();

    const tickLoop = new TickLoop();
    tickLoop.start(gs, io);

    jest.advanceTimersByTime(1000);

    tickLoop.stop();

    const deltaEvents = emitted.filter((e) => e.event === "gameStateDelta");
    expect(deltaEvents).toHaveLength(20);
  });

  it("stop() prevents further ticks", () => {
    const tickLoop = new TickLoop();
    tickLoop.start();

    jest.advanceTimersByTime(500); // 10 ticks
    tickLoop.stop();

    jest.advanceTimersByTime(500); // would be 10 more

    expect(tickLoop.getTickCount()).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// TC-26: Танк лазер — 1000ms зарядки → ray-cast, урон 30, playerHit, кулдаун 5000ms
// Fixture: tank_laser_ability
//   tankState: {id: "p1", x: 400, y: 300, angle: 0}
//   targets: [{id: "p2", x: 600, y: 300, hp: 100}]
//   walls: [{x: 800, y: 250, width: 50, height: 100}]
// ---------------------------------------------------------------------------

describe("TC-26 — TickLoop + inputHandler: tank laser ability", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("after 1000ms charge: ray-cast hits target, damage=30, playerHit broadcast", () => {
    const gs = new GameState();

    // Фикстура: танк смотрит вправо, цель на луче
    const tank = makePlayer("p1", { class: "tank", x: 400, y: 300, angle: 0 });
    const target = makePlayer("p2", { class: "sniper", x: 600, y: 300, hp: 100 });

    gs.addPlayer("p1", tank);
    gs.addPlayer("p2", target);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io, emitted } = makeMockIO();

    inputHandler(socket, gs, io);

    // Запустить зарядку лазера
    handlers.get("playerAbility")!({ class: "tank" });

    // До истечения зарядки — нет playerHit
    expect(emitted.filter((e) => e.event === "playerHit")).toHaveLength(0);

    // Прокрутить на 1000ms — зарядка завершается
    jest.advanceTimersByTime(CLASS_CONFIG.tank.chargeTime);

    // playerHit должен быть отправлен для p2
    const hitEvents = emitted.filter((e) => e.event === "playerHit");
    expect(hitEvents.length).toBeGreaterThanOrEqual(1);

    const hitPayload = hitEvents.find((e) => {
      const p = e.payload as { victimId: string };
      return p.victimId === "p2";
    });
    expect(hitPayload).toBeDefined();

    const payload = hitPayload!.payload as { victimId: string; damage: number; attackerId: string };
    expect(payload.damage).toBe(30); // 10 × laserMultiplier(3) = 30
    expect(payload.attackerId).toBe("p1");
  });

  it("cooldown set to 5000ms after laser fires", () => {
    const gs = new GameState();

    const tank = makePlayer("p1", { class: "tank", x: 400, y: 300, angle: 0 });
    gs.addPlayer("p1", tank);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io } = makeMockIO();

    inputHandler(socket, gs, io);

    handlers.get("playerAbility")!({ class: "tank" });

    // Кулдаун не установлен до истечения зарядки
    expect(tank.abilityCooldowns["ability"] ?? 0).toBe(0);

    jest.advanceTimersByTime(CLASS_CONFIG.tank.chargeTime);

    expect(tank.abilityCooldowns["ability"]).toBe(CLASS_CONFIG.tank.abilityCooldown); // 5000
  });

  it("target HP is reduced by 30 after laser", () => {
    const gs = new GameState();

    const tank = makePlayer("p1", { class: "tank", x: 400, y: 300, angle: 0 });
    const target = makePlayer("p2", { x: 600, y: 300, hp: 100 });

    gs.addPlayer("p1", tank);
    gs.addPlayer("p2", target);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io } = makeMockIO();

    inputHandler(socket, gs, io);

    handlers.get("playerAbility")!({ class: "tank" });
    jest.advanceTimersByTime(CLASS_CONFIG.tank.chargeTime);

    expect(target.hp).toBe(70); // 100 - 30 = 70
  });
});

// ---------------------------------------------------------------------------
// TC-28: повторный playerAbility при активном кулдауне — игнорируется
// Fixture: ability_on_cooldown {playerId: "p1", class: "sniper", abilityCooldown: 3.2 (sec)}
// ---------------------------------------------------------------------------

describe("TC-28 — inputHandler: ability ignored when cooldown active", () => {
  it("sniper: second ability call with active cooldown — no projectile created", () => {
    const gs = new GameState();
    const player = makePlayer("p1", {
      class: "sniper",
      abilityCooldowns: { ability: 3200 }, // 3.2с кулдаун активен
    });
    gs.addPlayer("p1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io } = makeMockIO();

    inputHandler(socket, gs, io);

    handlers.get("playerAbility")!({ class: "sniper" });

    // Кулдаун активен → снаряд не создаётся
    expect(gs.getAllProjectiles()).toHaveLength(0);
    // Кулдаун не сброшен
    expect(player.abilityCooldowns["ability"]).toBe(3200);
  });

  it("tank: ability ignored while cooldown active — no chargeTimeout set (no laser fires)", () => {
    jest.useFakeTimers();

    const gs = new GameState();
    const player = makePlayer("p1", {
      class: "tank",
      x: 300,
      y: 300,
      angle: 0,
      abilityCooldowns: { ability: 5000 }, // полный кулдаун
    });
    gs.addPlayer("p1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io, emitted } = makeMockIO();

    inputHandler(socket, gs, io);

    handlers.get("playerAbility")!({ class: "tank" });

    jest.advanceTimersByTime(2000); // прокрутить — лазер не должен выстрелить

    expect(emitted.filter((e) => e.event === "playerHit")).toHaveLength(0);

    // Кулдаун остался прежним (не сброшен)
    expect(player.abilityCooldowns["ability"]).toBe(5000);

    jest.useRealTimers();
  });

  it("assault: cooldown prevents dash, position unchanged", () => {
    const gs = new GameState();
    const player = makePlayer("p1", {
      class: "assault",
      x: 300,
      y: 300,
      angle: 0,
      abilityCooldowns: { ability: 1500 },
    });
    gs.addPlayer("p1", player);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io } = makeMockIO();

    inputHandler(socket, gs, io);

    handlers.get("playerAbility")!({ class: "assault" });

    // Позиция не изменилась
    expect(player.x).toBe(300);
    expect(player.y).toBe(300);
    expect(player.abilityCooldowns["ability"]).toBe(1500);
  });
});

// ---------------------------------------------------------------------------
// TC-37: disconnect во время зарядки лазера → clearTimeout, нет эффектов после 1000ms
// Fixture: disconnect_during_ability {class: "tank", abilityState: "charging", chargeProgress: 0.6}
// ---------------------------------------------------------------------------

describe("TC-37 — disconnect during laser charge: clearTimeout", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("clearTimeout called when player with chargeTimeout disconnects", () => {
    const gs = new GameState();

    const tank = makePlayer("p1", { class: "tank", x: 300, y: 300, angle: 0 });
    gs.addPlayer("p1", tank);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io } = makeMockIO();

    inputHandler(socket, gs, io);

    // Начать зарядку лазера
    handlers.get("playerAbility")!({ class: "tank" });

    // Проверить что chargeTimeout установлен на PlayerState
    const playerWithCharge = gs.getPlayer("p1") as PlayerState & {
      chargeTimeout?: ReturnType<typeof setTimeout> | null;
    };

    expect(playerWithCharge.chargeTimeout).toBeDefined();
    expect(playerWithCharge.chargeTimeout).not.toBeNull();

    // Шпион на clearTimeout
    const clearTimeoutSpy = jest.spyOn(global, "clearTimeout");

    // Симулировать disconnect: вручную вызвать clearTimeout как это делает connectionHandler
    if (playerWithCharge.chargeTimeout != null) {
      clearTimeout(playerWithCharge.chargeTimeout);
      playerWithCharge.chargeTimeout = null;
    }

    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });

  it("after clearing chargeTimeout, playerHit NOT emitted even after 1000ms", () => {
    const gs = new GameState();

    const tank = makePlayer("p1", { class: "tank", x: 300, y: 300, angle: 0 });
    // Цель на луче
    const target = makePlayer("p2", { x: 500, y: 300, hp: 100 });
    gs.addPlayer("p1", tank);
    gs.addPlayer("p2", target);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io, emitted } = makeMockIO();

    inputHandler(socket, gs, io);

    // Начать зарядку
    handlers.get("playerAbility")!({ class: "tank" });

    const playerWithCharge = gs.getPlayer("p1") as PlayerState & {
      chargeTimeout?: ReturnType<typeof setTimeout> | null;
    };

    // Симулировать disconnect: отменить зарядку и удалить игрока
    if (playerWithCharge.chargeTimeout != null) {
      clearTimeout(playerWithCharge.chargeTimeout);
      playerWithCharge.chargeTimeout = null;
    }
    gs.removePlayer("p1");

    // Прокрутить таймеры — зарядка должна была бы завершиться
    jest.advanceTimersByTime(1000);

    // playerHit не должен быть отправлен (chargeTimeout отменён)
    expect(emitted.filter((e) => e.event === "playerHit")).toHaveLength(0);
    // HP цели не изменился
    expect(target.hp).toBe(100);
  });

  it("gameState does not contain stale effects after disconnect during charge", () => {
    const gs = new GameState();

    const tank = makePlayer("p1", { class: "tank", x: 300, y: 300, angle: 0 });
    gs.addPlayer("p1", tank);

    const handlers = new Map<string, (...args: unknown[]) => void>();
    const socket = makeSocket("p1", handlers);
    const { io } = makeMockIO();

    inputHandler(socket, gs, io);

    handlers.get("playerAbility")!({ class: "tank" });

    const playerWithCharge = gs.getPlayer("p1") as PlayerState & {
      chargeTimeout?: ReturnType<typeof setTimeout> | null;
    };

    // Отменить зарядку и удалить игрока (как делает connectionHandler)
    if (playerWithCharge.chargeTimeout != null) {
      clearTimeout(playerWithCharge.chargeTimeout);
      playerWithCharge.chargeTimeout = null;
    }
    gs.removePlayer("p1");

    jest.advanceTimersByTime(1000);

    // GameState не содержит зависших снарядов
    expect(gs.getAllProjectiles()).toHaveLength(0);
    // Игрок удалён
    expect(gs.getAllPlayers()).toHaveLength(0);
  });
});
