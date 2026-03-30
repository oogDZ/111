// Integration tests for disconnect behaviour and authService retry
// TC-34: disconnect авторизованного игрока → reportMatchResult вызван с
//        корректными параметрами; гостевой disconnect → не вызван
// TC-35: retry при недоступности auth — fetch 503 x3, 4-й success;
//        задержки 1s, 2s, 4s; игра не блокируется (fake timers)

// ---------------------------------------------------------------------------
// Mocks — установить ДО импортов (jest hoisting)
// ---------------------------------------------------------------------------

// Mock jwtVerify to control auth behavior per test
jest.mock("../../src/middleware/jwtVerify", () => ({
  extractUserFromHandshake: jest.fn().mockReturnValue(null),
}));

import http from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { io as ClientIO, Socket as ClientSocket } from "socket.io-client";
import { GameState } from "../../src/game/GameState";
import { connectionHandler } from "../../src/handlers/connectionHandler";
import { extractUserFromHandshake } from "../../src/middleware/jwtVerify";
import * as authService from "../../src/services/authService";

const mockExtractUser = extractUserFromHandshake as jest.MockedFunction<
  typeof extractUserFromHandshake
>;

// ---------------------------------------------------------------------------
// Fixtures (plan-test.md § SVC-2 тестовые данные)
// ---------------------------------------------------------------------------

const authorized_disconnect = {
  playerId: "p4",
  userId: "550e8400-e29b-41d4-a716-446655440001",
  kills: 5,
  deaths: 2,
  timePlayed: 300,
};

const auth_retry_scenario = {
  userId: "550e8400-e29b-41d4-a716-446655440002",
  kills: 3,
  deaths: 1,
  timePlayed: 180,
  authStatus: 503,
};

// ---------------------------------------------------------------------------
// Test server helpers
// ---------------------------------------------------------------------------

interface TestServer {
  httpServer: http.Server;
  io: SocketIOServer;
  gameState: GameState;
  port: number;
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

function closeTestServer(srv: TestServer): Promise<void> {
  return new Promise((resolve) => {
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
  mockExtractUser.mockReset();
  mockExtractUser.mockReturnValue(null);
});

// ===========================================================================
// TC-34 — disconnect авторизованного / гостевого игрока
// ===========================================================================

describe("TC-34 — disconnect: reportMatchResult для авторизованных", () => {
  let srv: TestServer;
  let reportSpy: jest.SpyInstance;

  beforeEach(async () => {
    srv = await createTestServer();
    // Spy on reportMatchResult at module level — do NOT mock it so real function
    // is preserved but we can verify calls
    reportSpy = jest.spyOn(authService, "reportMatchResult");
    reportSpy.mockImplementation(() => {
      // No-op: prevent real HTTP calls in integration test
    });
  });

  afterEach(async () => {
    reportSpy.mockRestore();
    await closeTestServer(srv);
  });

  it(
    "авторизованный игрок: reportMatchResult вызван с {userId, kills, deaths, timePlayed}",
    (done) => {
      mockExtractUser.mockReturnValue({
        userId: authorized_disconnect.userId,
        username: "Player4",
      });

      const client = connectClient(srv.port);
      client.connect();

      client.once("gameState", () => {
        // Disconnect after connecting
        client.disconnect();

        // Wait for disconnect handler to fire
        setTimeout(() => {
          expect(reportSpy).toHaveBeenCalledTimes(1);
          expect(reportSpy).toHaveBeenCalledWith(
            authorized_disconnect.userId,
            expect.any(Number), // kills (0 — no gameplay)
            expect.any(Number), // deaths (0 — no gameplay)
            expect.any(Number), // timePlayed (seconds)
          );
          done();
        }, 100);
      });
    },
  );

  it(
    "авторизованный игрок: timePlayed >= 0 и передаётся корректно",
    (done) => {
      mockExtractUser.mockReturnValue({
        userId: authorized_disconnect.userId,
        username: "Player4",
      });

      const client = connectClient(srv.port);
      client.connect();

      client.once("gameState", () => {
        setTimeout(() => {
          client.disconnect();

          setTimeout(() => {
            expect(reportSpy).toHaveBeenCalledTimes(1);
            const [, , , timePlayed] = reportSpy.mock.calls[0] as [
              string,
              number,
              number,
              number,
            ];
            expect(timePlayed).toBeGreaterThanOrEqual(0);
            done();
          }, 100);
        }, 50);
      });
    },
  );

  it(
    "гостевой игрок: reportMatchResult НЕ вызван при отключении",
    (done) => {
      // mockExtractUser returns null (guest) — set by beforeEach
      const client = connectClient(srv.port);
      client.connect();

      client.once("gameState", () => {
        client.disconnect();

        setTimeout(() => {
          expect(reportSpy).not.toHaveBeenCalled();
          done();
        }, 100);
      });
    },
  );

  it(
    "авторизованный и гостевой: только авторизованный вызывает reportMatchResult",
    (done) => {
      const authorizedClient = connectClient(srv.port);
      const guestClient = connectClient(srv.port);

      // Первый клиент — авторизованный
      mockExtractUser.mockReturnValueOnce({
        userId: authorized_disconnect.userId,
        username: "AuthPlayer",
      });
      // Второй вызов — гостевой (null)
      mockExtractUser.mockReturnValueOnce(null);

      let connectedCount = 0;

      const onConnected = () => {
        connectedCount++;
        if (connectedCount === 2) {
          // Both connected — now disconnect both
          authorizedClient.disconnect();
          guestClient.disconnect();

          setTimeout(() => {
            expect(reportSpy).toHaveBeenCalledTimes(1);
            expect(reportSpy).toHaveBeenCalledWith(
              authorized_disconnect.userId,
              expect.any(Number),
              expect.any(Number),
              expect.any(Number),
            );
            done();
          }, 200);
        }
      };

      authorizedClient.connect();
      authorizedClient.once("gameState", onConnected);

      guestClient.connect();
      guestClient.once("gameState", onConnected);
    },
  );
});

// ===========================================================================
// TC-35 — retry при недоступности auth: 503 x3, 4-й успех
// ===========================================================================

describe("TC-35 — authService: exponential backoff retry при 503", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it(
    "fetch вызывается 4 раза: первые 3 возвращают 503, 4-й — 200",
    async () => {
      let fetchCallCount = 0;

      const mockFetch = jest.fn().mockImplementation(() => {
        fetchCallCount++;
        const callNum = fetchCallCount;

        if (callNum <= 3) {
          return Promise.resolve({
            ok: false,
            status: auth_retry_scenario.authStatus,
          } as Response);
        }

        return Promise.resolve({
          ok: true,
          status: 200,
        } as Response);
      });

      // Override global fetch for this test
      const originalFetch = global.fetch;
      global.fetch = mockFetch;

      try {
        // Import authService fresh to pick up fetch mock
        const { reportMatchResult } =
          await import("../../src/services/authService");

        reportMatchResult(
          auth_retry_scenario.userId,
          auth_retry_scenario.kills,
          auth_retry_scenario.deaths,
          auth_retry_scenario.timePlayed,
        );

        // Initial call (attempt 1)
        await Promise.resolve();
        await Promise.resolve();
        expect(fetchCallCount).toBe(1);

        // Advance past delay 1s → attempt 2
        await jest.advanceTimersByTimeAsync(1000);
        expect(fetchCallCount).toBe(2);

        // Advance past delay 2s → attempt 3
        await jest.advanceTimersByTimeAsync(2000);
        expect(fetchCallCount).toBe(3);

        // Advance past delay 4s → attempt 4 (success)
        await jest.advanceTimersByTimeAsync(4000);
        expect(fetchCallCount).toBe(4);

        // No more calls after success
        await jest.advanceTimersByTimeAsync(10000);
        expect(fetchCallCount).toBe(4);
      } finally {
        global.fetch = originalFetch;
      }
    },
  );

  it(
    "задержки между повторами: 1s, 2s, 4s (exponential backoff)",
    async () => {
      const callTimestamps: number[] = [];

      const mockFetch = jest.fn().mockImplementation(() => {
        // Record virtual time of each call
        callTimestamps.push(Date.now());

        if (callTimestamps.length <= 3) {
          return Promise.resolve({
            ok: false,
            status: 503,
          } as Response);
        }

        return Promise.resolve({
          ok: true,
          status: 200,
        } as Response);
      });

      const originalFetch = global.fetch;
      global.fetch = mockFetch;

      try {
        const { reportMatchResult } =
          await import("../../src/services/authService");

        const startTime = Date.now();

        reportMatchResult(
          auth_retry_scenario.userId,
          auth_retry_scenario.kills,
          auth_retry_scenario.deaths,
          auth_retry_scenario.timePlayed,
        );

        // Flush initial attempt
        await Promise.resolve();
        await Promise.resolve();

        // Advance through all retry delays
        await jest.advanceTimersByTimeAsync(1000);
        await jest.advanceTimersByTimeAsync(2000);
        await jest.advanceTimersByTimeAsync(4000);

        // Verify 4 calls occurred
        expect(callTimestamps).toHaveLength(4);

        // Verify timing:
        // Call 1: at startTime (t=0)
        // Call 2: after 1s delay → t=1000
        // Call 3: after 2s delay → t=3000
        // Call 4: after 4s delay → t=7000
        expect(callTimestamps[0]).toBe(startTime); // t=0
        expect(callTimestamps[1]).toBe(startTime + 1000); // t=1000
        expect(callTimestamps[2]).toBe(startTime + 3000); // t=3000
        expect(callTimestamps[3]).toBe(startTime + 7000); // t=7000
      } finally {
        global.fetch = originalFetch;
      }
    },
  );

  it(
    "после исчерпания попыток — игра не блокируется (reportMatchResult не бросает)",
    async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 503,
      } as Response);

      const originalFetch = global.fetch;
      global.fetch = mockFetch;

      try {
        const { reportMatchResult } =
          await import("../../src/services/authService");

        // reportMatchResult is void — does not throw, does not block
        expect(() => {
          reportMatchResult(
            auth_retry_scenario.userId,
            auth_retry_scenario.kills,
            auth_retry_scenario.deaths,
            auth_retry_scenario.timePlayed,
          );
        }).not.toThrow();

        // Advance through all retries
        await Promise.resolve();
        await Promise.resolve();
        await jest.advanceTimersByTimeAsync(1000);
        await jest.advanceTimersByTimeAsync(2000);
        await jest.advanceTimersByTimeAsync(4000);
        await Promise.resolve();
        await Promise.resolve();

        // All 4 attempts exhausted (1 initial + 3 retries)
        expect(mockFetch).toHaveBeenCalledTimes(4);
      } finally {
        global.fetch = originalFetch;
      }
    },
  );

  it(
    "TC-35 — 404 от auth: не повторяет запрос (только 1 вызов fetch)",
    async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 404,
      } as Response);

      const originalFetch = global.fetch;
      global.fetch = mockFetch;

      try {
        const { reportMatchResult } =
          await import("../../src/services/authService");

        reportMatchResult(
          auth_retry_scenario.userId,
          auth_retry_scenario.kills,
          auth_retry_scenario.deaths,
          auth_retry_scenario.timePlayed,
        );

        // Flush initial attempt
        await Promise.resolve();
        await Promise.resolve();

        // Advance past all possible retry delays — should NOT trigger more calls
        await jest.advanceTimersByTimeAsync(10000);
        await Promise.resolve();
        await Promise.resolve();

        // Only 1 attempt — 404 is non-retriable
        expect(mockFetch).toHaveBeenCalledTimes(1);
      } finally {
        global.fetch = originalFetch;
      }
    },
  );

  it(
    "TC-35 — 401 от auth: не повторяет запрос (только 1 вызов fetch)",
    async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 401,
      } as Response);

      const originalFetch = global.fetch;
      global.fetch = mockFetch;

      try {
        const { reportMatchResult } =
          await import("../../src/services/authService");

        reportMatchResult(
          auth_retry_scenario.userId,
          auth_retry_scenario.kills,
          auth_retry_scenario.deaths,
          auth_retry_scenario.timePlayed,
        );

        // Flush initial attempt
        await Promise.resolve();
        await Promise.resolve();

        // Advance past all possible retry delays — should NOT trigger more calls
        await jest.advanceTimersByTimeAsync(10000);
        await Promise.resolve();
        await Promise.resolve();

        // Only 1 attempt — 401 is non-retriable
        expect(mockFetch).toHaveBeenCalledTimes(1);
      } finally {
        global.fetch = originalFetch;
      }
    },
  );
});
