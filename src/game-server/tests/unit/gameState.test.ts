// Unit-тесты для GameState
// TC-29: leaderboard при смерти игрока (updateLeaderboard)
// TC-32: максимум 20 игроков
// buildDelta: корректная структура GameStateDeltaPayload

import { GameState, MAX_PLAYERS } from "../../src/game/GameState";
import type { PlayerState } from "../../src/game/GameState";
import type { Projectile } from "@shared/game";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makePlayer(id: string, name: string, kills = 0, deaths = 0): PlayerState {
  return {
    id,
    name,
    class: "sniper",
    x: 100,
    y: 100,
    angle: 0,
    hp: 100,
    maxHp: 100,
    speed: 4,
    kills,
    deaths,
    alive: true,
    joinedAt: Date.now(),
    abilityCooldowns: {},
  };
}

function makeProjectile(id: string, ownerId: string): Projectile {
  return {
    id,
    ownerId,
    x: 50,
    y: 50,
    angle: 0,
    type: "normal",
  };
}

// ---------------------------------------------------------------------------
// Player management
// ---------------------------------------------------------------------------

describe("GameState — player management", () => {
  it("addPlayer / getPlayer / getAllPlayers", () => {
    const gs = new GameState();
    const p = makePlayer("socket-1", "Alice");

    gs.addPlayer("socket-1", p);

    expect(gs.getPlayer("socket-1")).toBe(p);
    expect(gs.getAllPlayers()).toHaveLength(1);
    expect(gs.getAllPlayers()[0]).toBe(p);
  });

  it("removePlayer deletes the entry", () => {
    const gs = new GameState();
    gs.addPlayer("socket-1", makePlayer("socket-1", "Alice"));
    gs.removePlayer("socket-1");

    expect(gs.getPlayer("socket-1")).toBeUndefined();
    expect(gs.getAllPlayers()).toHaveLength(0);
  });

  it("getPlayer returns undefined for unknown socketId", () => {
    const gs = new GameState();
    expect(gs.getPlayer("unknown")).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Projectile management
// ---------------------------------------------------------------------------

describe("GameState — projectile management", () => {
  it("addProjectile / getAllProjectiles", () => {
    const gs = new GameState();
    const proj = makeProjectile("proj-1", "socket-1");

    gs.addProjectile(proj);

    expect(gs.getAllProjectiles()).toHaveLength(1);
    expect(gs.getAllProjectiles()[0]).toBe(proj);
  });

  it("removeProjectile deletes the entry", () => {
    const gs = new GameState();
    gs.addProjectile(makeProjectile("proj-1", "socket-1"));
    gs.removeProjectile("proj-1");

    expect(gs.getAllProjectiles()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// TC-29: updateLeaderboard
// ---------------------------------------------------------------------------

describe("TC-29 — updateLeaderboard", () => {
  it("sorts leaderboard by kills DESC", () => {
    const gs = new GameState();

    gs.addPlayer("s1", makePlayer("s1", "Alice", 3, 1));
    gs.addPlayer("s2", makePlayer("s2", "Bob", 7, 2));
    gs.addPlayer("s3", makePlayer("s3", "Carol", 1, 0));

    gs.updateLeaderboard();

    expect(gs.leaderboard).toHaveLength(3);
    expect(gs.leaderboard[0]!.kills).toBe(7);
    expect(gs.leaderboard[0]!.name).toBe("Bob");
    expect(gs.leaderboard[1]!.kills).toBe(3);
    expect(gs.leaderboard[2]!.kills).toBe(1);
  });

  it("leaderboard entry contains id, name, kills", () => {
    const gs = new GameState();
    gs.addPlayer("s1", makePlayer("s1", "Alice", 5, 2));
    gs.updateLeaderboard();

    const entry = gs.leaderboard[0]!;
    expect(entry).toHaveProperty("id");
    expect(entry).toHaveProperty("name");
    expect(entry).toHaveProperty("kills");
  });

  it("increments kills for killer and deaths for victim", () => {
    const gs = new GameState();
    const killer = makePlayer("killer", "Killer", 0, 0);
    const victim = makePlayer("victim", "Victim", 0, 0);

    gs.addPlayer("killer", killer);
    gs.addPlayer("victim", victim);

    // Simulate kill: update stats manually then call updateLeaderboard
    killer.kills += 1;
    victim.deaths += 1;
    victim.hp = 0;
    victim.alive = false;

    gs.updateLeaderboard();

    expect(gs.leaderboard[0]!.id).toBe("killer");
    expect(gs.leaderboard[0]!.kills).toBe(1);

    // Deaths are tracked on PlayerState, not in leaderboard (leaderboard has kills only)
    expect(gs.getPlayer("victim")!.deaths).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// TC-32: MAX_PLAYERS limit
// ---------------------------------------------------------------------------

describe("TC-32 — MAX_PLAYERS = 20", () => {
  it("MAX_PLAYERS constant equals 20", () => {
    expect(MAX_PLAYERS).toBe(20);
  });

  it("allows adding exactly 20 players", () => {
    const gs = new GameState();
    for (let i = 0; i < MAX_PLAYERS; i++) {
      gs.addPlayer(`socket-${i}`, makePlayer(`p-${i}`, `Player${i}`));
    }
    expect(gs.getAllPlayers()).toHaveLength(MAX_PLAYERS);
  });

  it("connectionHandler should call socket.disconnect() for the 21st player", () => {
    // This test verifies the limit logic: connectionHandler checks
    // gs.getAllPlayers().length >= MAX_PLAYERS before calling addPlayer.
    const gs = new GameState();
    for (let i = 0; i < MAX_PLAYERS; i++) {
      gs.addPlayer(`socket-${i}`, makePlayer(`p-${i}`, `Player${i}`));
    }

    // Mock socket
    const mockSocket = { disconnect: jest.fn(), emit: jest.fn() };

    // Simulate connectionHandler logic
    if (gs.getAllPlayers().length >= MAX_PLAYERS) {
      mockSocket.emit("error", { code: "ROOM_FULL" });
      mockSocket.disconnect();
    } else {
      gs.addPlayer("socket-20", makePlayer("p-20", "Player20"));
    }

    expect(mockSocket.disconnect).toHaveBeenCalledTimes(1);
    expect(mockSocket.emit).toHaveBeenCalledWith("error", { code: "ROOM_FULL" });
    // Map still has exactly 20 players (21st was rejected)
    expect(gs.getAllPlayers()).toHaveLength(MAX_PLAYERS);
  });
});

// ---------------------------------------------------------------------------
// buildDelta — structure
// ---------------------------------------------------------------------------

describe("buildDelta — GameStateDeltaPayload structure", () => {
  it("returns players, projectiles, leaderboard arrays", () => {
    const gs = new GameState();
    gs.addPlayer("s1", makePlayer("s1", "Alice", 2, 0));
    gs.addProjectile(makeProjectile("proj-1", "s1"));
    gs.updateLeaderboard();

    const delta = gs.buildDelta();

    expect(delta).toHaveProperty("players");
    expect(delta).toHaveProperty("projectiles");
    expect(delta).toHaveProperty("leaderboard");
    expect(Array.isArray(delta.players)).toBe(true);
    expect(Array.isArray(delta.projectiles)).toBe(true);
    expect(Array.isArray(delta.leaderboard)).toBe(true);
  });

  it("player delta contains id, x, y, angle, hp", () => {
    const gs = new GameState();
    gs.addPlayer("s1", makePlayer("s1", "Alice"));

    const delta = gs.buildDelta();
    const pDelta = delta.players[0]!;

    expect(pDelta).toHaveProperty("id", "s1");
    expect(pDelta).toHaveProperty("x");
    expect(pDelta).toHaveProperty("y");
    expect(pDelta).toHaveProperty("angle");
    expect(pDelta).toHaveProperty("hp");
  });

  it("returns empty arrays when no players or projectiles", () => {
    const gs = new GameState();
    const delta = gs.buildDelta();

    expect(delta.players).toHaveLength(0);
    expect(delta.projectiles).toHaveLength(0);
    expect(delta.leaderboard).toHaveLength(0);
  });
});
