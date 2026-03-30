// Load-тест broadcast: 20 подключённых клиентов, измерение latency
// TC-38: задержка buildDelta() + io.emit() < 10ms на каждом тике (за 5 секунд)
// TC-36: все 20 клиентов получают gameStateDelta в течение 100ms от начала тика (10 тиков)
// SSOT: Design SVC-2 § 1, § 4, § 9 | Issue #60 (TASK-32)
// Fixture: tick_broadcast_load {activePlayers: 20, tickIntervalMs: 50, testDurationMs: 5000}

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

// Extended timeout for load tests
jest.setTimeout(70000);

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

function connectClient(port: number, guestId: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const client = ClientIO(`http://localhost:${port}`, {
      transports: ["websocket"],
      autoConnect: false,
      query: { guestId },
    });
    const timer = setTimeout(() => {
      reject(new Error(`Client ${guestId} timed out waiting for gameState`));
    }, 5000);

    client.connect();
    client.once("gameState", () => {
      clearTimeout(timer);
      resolve(client);
    });
  });
}

async function connect20Clients(port: number): Promise<ClientSocket[]> {
  // concurrent_20_players fixture: 20 clients with unique guestIds
  return Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      connectClient(port, `load-guest-${i}-${Date.now()}`),
    ),
  );
}

// ---------------------------------------------------------------------------
// TC-38: задержка buildDelta() + io.emit() < 10ms на каждом тике
// Fixture: tick_broadcast_load {activePlayers: 20, tickIntervalMs: 50}
// ---------------------------------------------------------------------------

describe("TC-38 — buildDelta + emit latency < 10ms (20 players)", () => {
  let srv: TestServer;
  let clients: ClientSocket[] = [];

  beforeAll(async () => {
    srv = await createTestServer();
    // Stop the auto-started TickLoop — we'll use instrumented version
    srv.tickLoop.stop();
    clients = await connect20Clients(srv.port);
  }, 30000);

  afterAll(async () => {
    for (const client of clients) {
      client.disconnect();
    }
    await closeTestServer(srv);
  });

  it("buildDelta + emit latency < 10ms on each tick (100 ticks over 5 seconds)", async () => {
    expect(clients).toHaveLength(20);

    const latencies: number[] = [];

    // Run 100 ticks manually, measuring time of buildDelta + io.emit
    // Tick interval: 50ms × 100 = 5000ms
    await new Promise<void>((resolve) => {
      let tickCount = 0;
      const TARGET_TICKS = 100;
      const TICK_INTERVAL_MS = 50;

      const intervalId = setInterval(() => {
        const t0 = performance.now();

        // Simulate buildDelta + emit (same as TickLoop.tick() step 5)
        const delta = srv.gameState.buildDelta();
        srv.io.emit("gameStateDelta", delta);

        const latency = performance.now() - t0;
        latencies.push(latency);

        tickCount++;
        if (tickCount >= TARGET_TICKS) {
          clearInterval(intervalId);
          resolve();
        }
      }, TICK_INTERVAL_MS);
    });

    // Assert all latencies < 10ms
    expect(latencies).toHaveLength(100);

    const maxLatency = Math.max(...latencies);
    const avgLatency = latencies.reduce((a, b) => a + b, 0) / latencies.length;

    // TC-38: max latency < 10ms
    expect(maxLatency).toBeLessThan(10);

    // Sanity: at least 95 ticks measured
    expect(latencies.length).toBeGreaterThanOrEqual(95);

    // Log for visibility (won't fail test)
    if (process.env["VERBOSE_LOAD"]) {
      console.log(`Load test TC-38: max=${maxLatency.toFixed(3)}ms, avg=${avgLatency.toFixed(3)}ms`);
    }
  }, 15000);
});

// ---------------------------------------------------------------------------
// TC-36: все 20 клиентов получают gameStateDelta в течение 100ms (10 тиков)
// Fixture: concurrent_20_players {activePlayers: 20}
// ---------------------------------------------------------------------------

describe("TC-36 — all 20 clients receive gameStateDelta within 100ms (10 ticks)", () => {
  let srv: TestServer;
  let clients: ClientSocket[] = [];

  beforeAll(async () => {
    srv = await createTestServer();
    srv.tickLoop.stop(); // stop auto-started loop; use manual instrumented ticks
    clients = await connect20Clients(srv.port);
  }, 30000);

  afterAll(async () => {
    for (const client of clients) {
      client.disconnect();
    }
    await closeTestServer(srv);
  });

  it("all 20 clients receive each gameStateDelta within 100ms for 10 consecutive ticks", async () => {
    expect(clients).toHaveLength(20);

    const NUM_TICKS_TO_CHECK = 10;
    let failedPromises = 0;

    for (let tick = 0; tick < NUM_TICKS_TO_CHECK; tick++) {
      const tickStart = Date.now();

      // Create promises: each client must receive gameStateDelta within 100ms
      const receivePromises = clients.map((client) => {
        return new Promise<void>((resolve, reject) => {
          const deadline = setTimeout(() => {
            reject(new Error(`Client ${client.id} did not receive gameStateDelta within 100ms`));
          }, 100);

          client.once("gameStateDelta", () => {
            clearTimeout(deadline);
            const receiveTime = Date.now() - tickStart;
            // Assert individual receive time <= 100ms (already enforced by setTimeout above)
            if (receiveTime > 100) {
              reject(new Error(`Client ${client.id} received after ${receiveTime}ms (>100ms)`));
            } else {
              resolve();
            }
          });
        });
      });

      // Emit the tick
      const delta = srv.gameState.buildDelta();
      srv.io.emit("gameStateDelta", delta);

      // Wait for all clients to receive (or count failures)
      const results = await Promise.allSettled(receivePromises);
      const tickFailures = results.filter((r) => r.status === "rejected").length;
      failedPromises += tickFailures;

      // Small gap between ticks to avoid message queue overflow
      await new Promise((resolve) => setTimeout(resolve, 55));
    }

    // All 10 × 20 = 200 receive promises should resolve without timeout
    expect(failedPromises).toBe(0);
  }, 30000);
});
