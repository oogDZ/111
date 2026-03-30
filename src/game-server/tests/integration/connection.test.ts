// Integration tests for connectionHandler
// TC-19: клиент подключается → gameState с players и walls, broadcast playerSpawned
// TC-20: JWT клиент → userId привязан к PlayerState; без JWT — guestId
// TC-22: TickLoop broadcast — клиент получает gameStateDelta 20 ± 1 раз за 1 секунду
// TC-33: disconnect → PlayerState удалён, broadcast playerLeft, timePlayed рассчитан
// TC-34: авторизованный disconnect → reportMatchResult вызван; гостевой — не вызван
// TC-37: disconnect во время зарядки лазера → clearTimeout(chargeTimeout)

// Mock authService to prevent real HTTP calls in tests
jest.mock("../../src/services/authService", () => ({
  reportMatchResult: jest.fn(),
}));

// Mock jwtVerify to control auth behavior per test
jest.mock("../../src/middleware/jwtVerify", () => ({
  extractUserFromHandshake: jest.fn().mockReturnValue(null),
}));

import http from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { io as ClientIO, Socket as ClientSocket } from "socket.io-client";
import { GameState, MAX_PLAYERS } from "../../src/game/GameState";
import { TickLoop } from "../../src/game/TickLoop";
import { connectionHandler } from "../../src/handlers/connectionHandler";
import { reportMatchResult } from "../../src/services/authService";
import { extractUserFromHandshake } from "../../src/middleware/jwtVerify";

// Typed mock references
const mockReportMatchResult = reportMatchResult as jest.MockedFunction<typeof reportMatchResult>;
const mockExtractUser = extractUserFromHandshake as jest.MockedFunction<typeof extractUserFromHandshake>;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface TestServer {
  httpServer: http.Server;
  io: SocketIOServer;
  gameState: GameState;
  port: number;
  tickLoop?: TickLoop;
}

function createTestServer(): Promise<TestServer> {
  return new Promise((resolve) => {
    const httpSrv = http.createServer();
    const gameState = new GameState();
    const ioSrv = new SocketIOServer(httpSrv, { cors: { origin: "*" } });

    ioSrv.on("connection", (socket) => {
      connectionHandler(socket, gameState, ioSrv);
    });

    httpSrv.listen(0, () => {
      const addr = httpSrv.address() as { port: number };
      resolve({ httpServer: httpSrv, io: ioSrv, gameState, port: addr.port });
    });
  });
}

function createTestServerWithTickLoop(): Promise<TestServer> {
  return new Promise((resolve) => {
    const httpSrv = http.createServer();
    const gameState = new GameState();
    const ioSrv = new SocketIOServer(httpSrv, { cors: { origin: "*" } });
    const tickLoop = new TickLoop();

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
    if (srv.tickLoop !== undefined) {
      srv.tickLoop.stop();
    }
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

// ---------------------------------------------------------------------------
// Reset mocks between tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  mockReportMatchResult.mockReset();
  mockExtractUser.mockReset();
  mockExtractUser.mockReturnValue(null);
});

// ---------------------------------------------------------------------------
// TC-19: connection → gameState + playerSpawned broadcast
// ---------------------------------------------------------------------------

describe("TC-19 — connection: gameState + playerSpawned broadcast", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  });

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("new client receives gameState with players and walls", (done) => {
    const client = connectClient(srv.port);
    client.connect();

    client.once("gameState", (payload) => {
      expect(payload).toHaveProperty("players");
      expect(payload).toHaveProperty("walls");
      expect(Array.isArray(payload.players)).toBe(true);
      expect(Array.isArray(payload.walls)).toBe(true);
      expect(payload.walls.length).toBeGreaterThan(0);
      client.disconnect();
      done();
    });
  });

  it("existing client receives playerSpawned when new client connects", (done) => {
    const client1 = connectClient(srv.port);
    const client2 = connectClient(srv.port);

    client1.connect();
    client1.once("gameState", () => {
      client2.connect();
      client1.once("playerSpawned", (payload) => {
        expect(payload).toHaveProperty("playerId");
        expect(payload).toHaveProperty("x");
        expect(payload).toHaveProperty("y");
        expect(payload).toHaveProperty("hp");
        client1.disconnect();
        client2.disconnect();
        done();
      });
    });
  });

  it("player is added to gameState after connection", (done) => {
    const client = connectClient(srv.port);
    client.connect();

    client.once("gameState", () => {
      setImmediate(() => {
        expect(srv.gameState.getAllPlayers().length).toBe(1);
        client.disconnect();
        done();
      });
    });
  });
});

// ---------------------------------------------------------------------------
// TC-22: TickLoop broadcast — gameStateDelta received 20 ± 1 times in 1 second
// ---------------------------------------------------------------------------

describe("TC-22 — TickLoop broadcast: gameStateDelta at 20 tps", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServerWithTickLoop();
  });

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("client receives gameStateDelta approximately 20 times in 1 second", (done) => {
    const client = connectClient(srv.port);
    const receivedAt: number[] = [];

    client.connect();

    client.once("gameState", () => {
      client.on("gameStateDelta", () => {
        receivedAt.push(Date.now());
      });

      setTimeout(() => {
        client.disconnect();

        const count = receivedAt.length;
        expect(count).toBeGreaterThanOrEqual(19);
        expect(count).toBeLessThanOrEqual(21);
        done();
      }, 1000);
    });
  }, 5000);

  it("interval between consecutive gameStateDelta events does not exceed 55ms", (done) => {
    const client = connectClient(srv.port);
    const receivedAt: number[] = [];

    client.connect();

    client.once("gameState", () => {
      client.on("gameStateDelta", () => {
        receivedAt.push(Date.now());
      });

      setTimeout(() => {
        client.disconnect();

        // Need at least 2 events to compare intervals
        expect(receivedAt.length).toBeGreaterThanOrEqual(2);

        for (let i = 1; i < receivedAt.length; i++) {
          const interval = receivedAt[i]! - receivedAt[i - 1]!;
          expect(interval).toBeLessThanOrEqual(55);
        }
        done();
      }, 1000);
    });
  }, 5000);
});

// ---------------------------------------------------------------------------
// TC-20: JWT клиент → userId привязан; без JWT → guestId
// ---------------------------------------------------------------------------

describe("TC-20 — JWT auth: userId vs guestId", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  });

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("authorized client — userId is set on PlayerState", (done) => {
    const testUserId = "550e8400-e29b-41d4-a716-446655440000";
    const testUsername = "TestUser";

    mockExtractUser.mockReturnValue({ userId: testUserId, username: testUsername });

    const client = connectClient(srv.port);
    client.connect();

    client.once("gameState", () => {
      setImmediate(() => {
        const players = srv.gameState.getAllPlayers();
        expect(players).toHaveLength(1);
        expect(players[0]!.userId).toBe(testUserId);
        expect(players[0]!.name).toBe(testUsername);
        client.disconnect();
        done();
      });
    });
  });

  it("guest client — userId is undefined, guestId is set", (done) => {
    const client = connectClient(srv.port, { query: { guestId: "custom-guest-id" } });
    client.connect();

    client.once("gameState", () => {
      setImmediate(() => {
        const players = srv.gameState.getAllPlayers();
        expect(players).toHaveLength(1);
        expect(players[0]!.userId).toBeUndefined();
        expect(players[0]!.guestId).toBe("custom-guest-id");
        client.disconnect();
        done();
      });
    });
  });
});

// ---------------------------------------------------------------------------
// TC-33: disconnect → PlayerState удалён, broadcast playerLeft, timePlayed рассчитан
// ---------------------------------------------------------------------------

describe("TC-33 — disconnect: PlayerState removed + playerLeft broadcast", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  });

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("PlayerState is removed from gameState after disconnect", (done) => {
    const client = connectClient(srv.port);
    client.connect();

    client.once("gameState", () => {
      setImmediate(() => {
        expect(srv.gameState.getAllPlayers()).toHaveLength(1);
        client.disconnect();

        setTimeout(() => {
          expect(srv.gameState.getAllPlayers()).toHaveLength(0);
          done();
        }, 100);
      });
    });
  });

  it("broadcast playerLeft when client disconnects", (done) => {
    const observer = connectClient(srv.port);
    const clientToDisconnect = connectClient(srv.port);

    observer.connect();
    observer.once("gameState", () => {
      clientToDisconnect.connect();
      clientToDisconnect.once("gameState", () => {
        observer.once("playerLeft", (payload) => {
          expect(payload).toHaveProperty("playerId");
          observer.disconnect();
          done();
        });
        clientToDisconnect.disconnect();
      });
    });
  });
});

// ---------------------------------------------------------------------------
// TC-34: авторизованный disconnect → reportMatchResult вызван; гостевой — нет
// ---------------------------------------------------------------------------

describe("TC-34 — disconnect: reportMatchResult for authorized only", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  });

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("authorized player — reportMatchResult called on disconnect", (done) => {
    const testUserId = "550e8400-e29b-41d4-a716-446655440000";

    mockExtractUser.mockReturnValue({ userId: testUserId, username: "TestUser" });

    const client = connectClient(srv.port);
    client.connect();

    client.once("gameState", () => {
      client.disconnect();

      setTimeout(() => {
        expect(mockReportMatchResult).toHaveBeenCalledTimes(1);
        expect(mockReportMatchResult).toHaveBeenCalledWith(
          testUserId,
          expect.any(Number),
          expect.any(Number),
          expect.any(Number),
        );
        done();
      }, 100);
    });
  });

  it("guest player — reportMatchResult NOT called on disconnect", (done) => {
    const client = connectClient(srv.port);
    client.connect();

    client.once("gameState", () => {
      client.disconnect();

      setTimeout(() => {
        expect(mockReportMatchResult).not.toHaveBeenCalled();
        done();
      }, 100);
    });
  });
});

// ---------------------------------------------------------------------------
// TC-37: disconnect во время зарядки лазера → clearTimeout(chargeTimeout)
// ---------------------------------------------------------------------------

describe("TC-37 — disconnect during laser charge: clearTimeout", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  });

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("chargeTimeout is cleared when player disconnects during laser charge", (done) => {
    const client = connectClient(srv.port);
    const clearTimeoutSpy = jest.spyOn(global, "clearTimeout");

    client.connect();

    client.once("gameState", () => {
      setImmediate(() => {
        // Simulate tank laser charge by setting chargeTimeout on PlayerState
        const socketId = [...srv.gameState.players.keys()][0]!;
        const player = srv.gameState.getPlayer(socketId) as {
          chargeTimeout?: ReturnType<typeof setTimeout>;
        };

        const fakeTimeout = setTimeout(() => {
          // Laser would fire here — but disconnect should cancel it
        }, 5000);

        player.chargeTimeout = fakeTimeout;

        client.disconnect();

        setTimeout(() => {
          expect(clearTimeoutSpy).toHaveBeenCalledWith(fakeTimeout);
          clearTimeoutSpy.mockRestore();
          done();
        }, 100);
      });
    });
  });
});

// ---------------------------------------------------------------------------
// ROOM_FULL: лимит 20 игроков (REQ-27)
// ---------------------------------------------------------------------------

describe("ROOM_FULL — max 20 players", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  });

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("21st client receives ROOM_FULL error and is disconnected", (done) => {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      srv.gameState.addPlayer(`fake-socket-${i}`, {
        id: `fake-socket-${i}`,
        name: `Player${i}`,
        class: "sniper",
        x: 100,
        y: 100,
        angle: 0,
        hp: 100,
        maxHp: 100,
        speed: 4,
        kills: 0,
        deaths: 0,
        alive: true,
        joinedAt: Date.now(),
        abilityCooldowns: {},
      });
    }

    const client = connectClient(srv.port);
    client.connect();

    client.once("error", (payload) => {
      expect(payload).toEqual({ code: "ROOM_FULL" });
      done();
    });
  });
});

// ---------------------------------------------------------------------------
// playerJoin: класс и HP обновляются из ClassConfig
// ---------------------------------------------------------------------------

describe("playerJoin — class and HP update", () => {
  let srv: TestServer;

  beforeEach(async () => {
    srv = await createTestServer();
  });

  afterEach(async () => {
    await closeTestServer(srv);
  });

  it("tank class sets HP to 200 and broadcasts playerSpawned", (done) => {
    const client = connectClient(srv.port);
    client.connect();

    client.once("gameState", () => {
      client.emit("playerJoin", { class: "tank", name: "TankPlayer" });

      client.once("playerSpawned", (payload) => {
        expect(payload).toHaveProperty("class", "tank");
        expect(payload).toHaveProperty("hp", 200);

        setImmediate(() => {
          const players = srv.gameState.getAllPlayers();
          expect(players[0]!.hp).toBe(200);
          expect(players[0]!.maxHp).toBe(200);
          expect(players[0]!.class).toBe("tank");
          client.disconnect();
          done();
        });
      });
    });
  });

  it("sniper class sets HP to 100", (done) => {
    const client = connectClient(srv.port);
    client.connect();

    client.once("gameState", () => {
      client.emit("playerJoin", { class: "sniper", name: "SniperPlayer" });

      client.once("playerSpawned", (payload) => {
        expect(payload).toHaveProperty("class", "sniper");
        expect(payload).toHaveProperty("hp", 100);
        client.disconnect();
        done();
      });
    });
  });
});
