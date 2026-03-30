// Integration tests for full game cycle: shoot → hit → death → respawn → 20 players
// TC-24: P1 shoots at P2 → playerHit received within 3 ticks, damage=10, HP reduced
// TC-29: P1 shoots until P2 HP <= 0 → playerDied broadcast, kills P1 = 1
// TC-30: P2 sends playerRespawn(sniper) → playerSpawned broadcast, hp=100
// TC-36: 20 clients connect simultaneously → all receive gameState, no race condition
// SSOT: Design SVC-2 § 4 | Issue #58 (TASK-30)

// ---------------------------------------------------------------------------
// Mocks — set up BEFORE imports (jest hoisting)
// ---------------------------------------------------------------------------

jest.mock("../../src/services/authService", () => ({
  reportMatchResult: jest.fn(),
}));

jest.mock("../../src/middleware/jwtVerify", () => ({
  extractUserFromHandshake: jest.fn().mockReturnValue(null),
}));

import http from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { io as ClientIO, Socket as ClientSocket } from "socket.io-client";
import { GameState } from "../../src/game/GameState";
import { TickLoop } from "../../src/game/TickLoop";
import { connectionHandler } from "../../src/handlers/connectionHandler";
import type { PlayerHitPayload, PlayerDiedPayload, PlayerSpawnedPayload } from "@shared/game";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface TestServer {
  httpServer: http.Server;
  io: SocketIOServer;
  gameState: GameState;
  port: number;
  tickLoop: TickLoop;
}

function createTestServer(): Promise<TestServer> {
  return new Promise((resolve) => {
    const httpSrv = http.createServer();
    const gameState = new GameState();
    const ioSrv = new SocketIOServer(httpSrv, { cors: { origin: "*" } });
    const tickLoop = new TickLoop();

    // connectionHandler registers inputHandler internally (step 6)
    ioSrv.on("connection", (socket) => {
      connectionHandler(socket, gameState, ioSrv);
    });

    httpSrv.listen(0, () => {
      const addr = httpSrv.address() as { port: number };
      tickLoop.start(gameState, ioSrv);
      resolve({ httpServer: httpSrv, io: ioSrv, gameState, port: addr.port, tickLoop });
    });
  });
}

function closeTestServer(srv: TestServer): Promise<void> {
  return new Promise((resolve) => {
    srv.tickLoop.stop();
    srv.io.close(() => {
      srv.httpServer.close(() => resolve());
    });
  });
}

function connectClient(port: number, opts?: Record<string, unknown>): ClientSocket {
  return ClientIO(`http://localhost:${port}`, {
    transports: ["websocket"],
    autoConnect: false,
    ...opts,
  });
}

// Connect client and wait for initial gameState
function connectAndWaitForGameState(
  port: number,
  opts?: Record<string, unknown>,
): Promise<{ client: ClientSocket; socketId: string }> {
  return new Promise((resolve, reject) => {
    const client = connectClient(port, opts);
    const timer = setTimeout(() => {
      reject(new Error("Timeout waiting for initial gameState after connect"));
    }, 3000);

    client.connect();
    client.once("gameState", () => {
      clearTimeout(timer);
      resolve({ client, socketId: client.id ?? "" });
    });
  });
}

// Wait for a specific event on a socket within timeout ms
function waitForEvent<T>(
  socket: ClientSocket,
  event: string,
  timeoutMs = 2000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for '${event}' after ${timeoutMs}ms`));
    }, timeoutMs);

    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

// Wait for playerSpawned with specific playerId (filter through multiple events)
function waitForPlayerSpawned(
  socket: ClientSocket,
  targetPlayerId: string,
  timeoutMs = 3000,
): Promise<PlayerSpawnedPayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("playerSpawned", handler);
      reject(new Error(`Timeout waiting for playerSpawned(${targetPlayerId}) after ${timeoutMs}ms`));
    }, timeoutMs);

    const handler = (payload: PlayerSpawnedPayload) => {
      if (payload.playerId === targetPlayerId) {
        clearTimeout(timer);
        socket.off("playerSpawned", handler);
        resolve(payload);
      }
    };

    socket.on("playerSpawned", handler);
  });
}

// Join a player and wait for the class-specific playerSpawned event
// Returns the socketId of the player from gameState
async function joinPlayer(
  client: ClientSocket,
  playerClass: "sniper" | "tank" | "assault",
  name: string,
  _srv: TestServer,
): Promise<string> {
  // The socket ID on client side is client.id (defined after connection)
  const socketId = client.id ?? "";

  const spawnedPromise = waitForPlayerSpawned(client, socketId);
  client.emit("playerJoin", { class: playerClass, name });
  await spawnedPromise;

  return socketId;
}

// ---------------------------------------------------------------------------
// TC-24: P1 shoots at P2 → playerHit within 3 ticks (150ms)
// ---------------------------------------------------------------------------

describe("TC-24 — shoot → playerHit within 3 ticks", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  }, 5000);

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("after playerJoin and playerShoot, playerHit is received; damage=10; HP decreases", async () => {
    const { client: client1 } = await connectAndWaitForGameState(srv.port);
    const { client: client2 } = await connectAndWaitForGameState(srv.port);

    try {
      // Both players join
      const p1Id = await joinPlayer(client1, "sniper", "P1", srv);
      const p2Id = await joinPlayer(client2, "sniper", "P2", srv); // sniper: hp=100

      const p1State = srv.gameState.getPlayer(p1Id);
      const p2State = srv.gameState.getPlayer(p2Id);

      expect(p1State).toBeDefined();
      expect(p2State).toBeDefined();

      // Place projectile at p2's exact position (instant hit after dt physics)
      // Angle: p1 → p2
      const dx = p2State!.x - p1State!.x;
      const dy = p2State!.y - p1State!.y;
      const angle = Math.atan2(dy, dx);

      // Wait for playerHit on client1 or client2
      const hitPromise = Promise.race([
        waitForEvent<PlayerHitPayload>(client1, "playerHit", 1000),
        waitForEvent<PlayerHitPayload>(client2, "playerHit", 1000),
      ]);

      // Shoot from very close to p2 so it hits within first tick
      const shootX = p2State!.x - Math.cos(angle) * 5;
      const shootY = p2State!.y - Math.sin(angle) * 5;

      client1.emit("playerShoot", { x: shootX, y: shootY, angle, type: "normal" });

      const hit = await hitPromise;

      expect(hit.victimId).toBe(p2Id);
      expect(hit.damage).toBe(10);
      expect(hit.attackerId).toBe(p1Id);
      expect(hit.newHp).toBeLessThan(100);
    } finally {
      client1.disconnect();
      client2.disconnect();
    }
  }, 10000);
});

// ---------------------------------------------------------------------------
// TC-29: repeated shots → playerDied; kills P1 = 1
// ---------------------------------------------------------------------------

describe("TC-29 — repeated shots → playerDied, kills increment", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  }, 5000);

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("10 hits → both clients receive playerDied; kills P1 = 1", async () => {
    const { client: client1 } = await connectAndWaitForGameState(srv.port);
    const { client: client2 } = await connectAndWaitForGameState(srv.port);

    try {
      const p1Id = await joinPlayer(client1, "sniper", "P1", srv);
      const p2Id = await joinPlayer(client2, "sniper", "P2", srv);

      const p1State = srv.gameState.getPlayer(p1Id);
      const p2State = srv.gameState.getPlayer(p2Id);
      expect(p1State).toBeDefined();
      expect(p2State).toBeDefined();

      // Listen for playerDied on both clients
      const p1DiedPromise = waitForEvent<PlayerDiedPayload>(client1, "playerDied", 10000);
      const p2DiedPromise = waitForEvent<PlayerDiedPayload>(client2, "playerDied", 10000);

      // Fire 10 projectiles directly at P2 (100 HP / 10 damage = 10 hits needed)
      // Place each projectile just before P2 on each tick
      const dx = p2State!.x - p1State!.x;
      const dy = p2State!.y - p1State!.y;
      const angle = Math.atan2(dy, dx);

      // Shoot in a loop with slight delay between shots (aligned with ticks)
      const shootIntervalId = setInterval(() => {
        const currentP2 = srv.gameState.getPlayer(p2Id);
        const currentP1 = srv.gameState.getPlayer(p1Id);
        if (currentP2 === undefined || !currentP2.alive || currentP1 === undefined) {
          return;
        }
        // Place projectile just before P2 — will hit on next physics tick
        const targetAngle = Math.atan2(currentP2.y - currentP1.y, currentP2.x - currentP1.x);
        const shootX = currentP2.x - Math.cos(targetAngle) * 5;
        const shootY = currentP2.y - Math.sin(targetAngle) * 5;
        client1.emit("playerShoot", { x: shootX, y: shootY, angle: targetAngle, type: "normal" });
      }, 80);

      const [p1Died, p2Died] = await Promise.all([p1DiedPromise, p2DiedPromise]);
      clearInterval(shootIntervalId);

      expect(p1Died.victimId).toBe(p2Id);
      expect(p1Died.killerId).toBe(p1Id);
      expect(p2Died.victimId).toBe(p2Id);
      expect(p2Died.killerId).toBe(p1Id);

      // kills P1 = 1 (leaderboard updated)
      expect(p1State!.kills).toBe(1);
    } finally {
      client1.disconnect();
      client2.disconnect();
    }
  }, 20000);
});

// ---------------------------------------------------------------------------
// TC-30: P2 sends playerRespawn(sniper) → both clients receive playerSpawned with hp=100
// ---------------------------------------------------------------------------

describe("TC-30 — playerRespawn → playerSpawned with hp=100", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  }, 5000);

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("after playerDied, playerRespawn(sniper) → both receive playerSpawned(hp=100, class=sniper)", async () => {
    const { client: client1 } = await connectAndWaitForGameState(srv.port);
    const { client: client2 } = await connectAndWaitForGameState(srv.port);

    try {
      const p1Id = await joinPlayer(client1, "sniper", "P1", srv);
      const p2Id = await joinPlayer(client2, "sniper", "P2", srv);

      const p1State = srv.gameState.getPlayer(p1Id);
      const p2State = srv.gameState.getPlayer(p2Id);
      expect(p1State).toBeDefined();
      expect(p2State).toBeDefined();

      // Kill P2
      const diedPromise = waitForEvent<PlayerDiedPayload>(client2, "playerDied", 10000);

      const shootIntervalId = setInterval(() => {
        const currentP2 = srv.gameState.getPlayer(p2Id);
        const currentP1 = srv.gameState.getPlayer(p1Id);
        if (currentP2 === undefined || !currentP2.alive || currentP1 === undefined) {
          return;
        }
        const targetAngle = Math.atan2(currentP2.y - currentP1.y, currentP2.x - currentP1.x);
        const shootX = currentP2.x - Math.cos(targetAngle) * 5;
        const shootY = currentP2.y - Math.sin(targetAngle) * 5;
        client1.emit("playerShoot", { x: shootX, y: shootY, angle: targetAngle, type: "normal" });
      }, 80);

      await diedPromise;
      clearInterval(shootIntervalId);

      expect(p2State!.alive).toBe(false);

      // TC-30: P2 respawns — both clients should receive playerSpawned for p2Id
      const p1RespawnPromise = waitForPlayerSpawned(client1, p2Id, 3000);
      const p2RespawnPromise = waitForPlayerSpawned(client2, p2Id, 3000);

      client2.emit("playerRespawn", { class: "sniper" });

      const [spawnP1, spawnP2] = await Promise.all([p1RespawnPromise, p2RespawnPromise]);

      expect(spawnP1.playerId).toBe(p2Id);
      expect(spawnP1.class).toBe("sniper");
      expect(spawnP1.hp).toBe(100);

      expect(spawnP2.playerId).toBe(p2Id);
      expect(spawnP2.class).toBe("sniper");
      expect(spawnP2.hp).toBe(100);

      // Verify P2 alive in gameState
      expect(p2State!.alive).toBe(true);
      expect(p2State!.hp).toBe(100);
    } finally {
      client1.disconnect();
      client2.disconnect();
    }
  }, 20000);
});

// ---------------------------------------------------------------------------
// TC-36: 20 clients connect simultaneously → all receive gameState, no race condition
// Fixture: concurrent_20_players
// ---------------------------------------------------------------------------

describe("TC-36 — 20 clients connect simultaneously", () => {
  let srv: TestServer;
  let clients: ClientSocket[] = [];

  beforeEach(async () => {
    srv = await createTestServer();
  }, 5000);

  afterEach(async () => {
    for (const client of clients) {
      client.disconnect();
    }
    clients = [];
    await closeTestServer(srv);
  });

  it("all 20 clients receive gameState; gameState has 20 players; no race condition", async () => {
    // concurrent_20_players fixture: 20 clients with unique guestIds
    const connectPromises = Array.from({ length: 20 }, (_, i) => {
      return new Promise<ClientSocket>((resolve, reject) => {
        const client = connectClient(srv.port, {
          query: { guestId: `guest-concurrent-${i}-${Date.now()}` },
        });
        const timer = setTimeout(() => {
          reject(new Error(`Client ${i} did not receive gameState in time`));
        }, 5000);

        client.connect();
        client.once("gameState", () => {
          clearTimeout(timer);
          resolve(client);
        });
      });
    });

    clients = await Promise.all(connectPromises);

    // All 20 clients connected and received gameState
    expect(clients).toHaveLength(20);

    for (const client of clients) {
      expect(client.connected).toBe(true);
    }

    // Brief settling time for async gameState updates
    await new Promise((resolve) => setTimeout(resolve, 100));

    // GameState has exactly 20 players (no race condition dropped any)
    expect(srv.gameState.getAllPlayers()).toHaveLength(20);
  }, 15000);

  it("gameState payload from each client contains walls array (non-empty)", async () => {
    const gameStatePromises = Array.from({ length: 5 }, (_, i) => {
      return new Promise<{ walls: unknown[]; players: unknown[] }>((resolve, reject) => {
        const client = connectClient(srv.port, {
          query: { guestId: `guest-walls-${i}` },
        });
        const timer = setTimeout(() => {
          reject(new Error(`Client ${i} timed out`));
        }, 3000);

        client.connect();
        clients.push(client);

        client.once("gameState", (payload: { walls: unknown[]; players: unknown[] }) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });
    });

    const states = await Promise.all(gameStatePromises);

    for (const state of states) {
      expect(Array.isArray(state.walls)).toBe(true);
      expect(state.walls.length).toBeGreaterThan(0);
      expect(Array.isArray(state.players)).toBe(true);
    }
  }, 10000);
});
