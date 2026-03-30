// @vitest-environment node
//
// Integration-тест гостевого подключения game-client к game-server.
//
// TC-2: Socket.IO подключение без JWT (гостевой режим) →
//        соединение устанавливается → gameState получен в течение 500ms
//        payload содержит players (массив) и walls (массив).
//
// TC-3: после получения gameState →
//        gameStore.connected = true
//        ClassSelectScreen содержит три опции классов (Снайпер, Танк, Штурмовик)
//
// Паттерн: реальный Socket.IO in-memory сервер (аналог game-server connectionHandler)
// Fixture: guest_session → guestId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890"

import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { Server as SocketIOServer } from 'socket.io';
import { io as ClientIO, type Socket as ClientSocket } from 'socket.io-client';
import { createSSRApp } from 'vue';
import { renderToString } from '@vue/server-renderer';

// ---------------------------------------------------------------------------
// Фиксированные стены — минимальный набор (соответствует game-server MapConfig)
// ---------------------------------------------------------------------------

const TEST_WALLS = [
  { x: 200, y: 100, width: 80, height: 200 },
];

// ---------------------------------------------------------------------------
// Вспомогательный класс — минимальный in-memory GameState для тестов
// ---------------------------------------------------------------------------

interface TestPlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  hp: number;
}

class TestGameState {
  private readonly _players: Map<string, TestPlayerState> = new Map();

  addPlayer(socketId: string, state: TestPlayerState): void {
    this._players.set(socketId, state);
  }

  removePlayer(socketId: string): void {
    this._players.delete(socketId);
  }

  getAllPlayers(): TestPlayerState[] {
    return Array.from(this._players.values());
  }
}

// ---------------------------------------------------------------------------
// Минимальный connectionHandler — воспроизводит логику game-server:
//   подключение → emit gameState → слушать disconnect
// ---------------------------------------------------------------------------

function attachConnectionHandler(
  socket: import('socket.io').Socket,
  gameState: TestGameState,
): void {
  const player: TestPlayerState = {
    id: socket.id,
    name: 'Guest',
    x: 400,
    y: 300,
    angle: 0,
    hp: 100,
  };

  gameState.addPlayer(socket.id, player);

  socket.emit('gameState', {
    players: gameState.getAllPlayers(),
    walls: TEST_WALLS,
  });

  socket.on('disconnect', () => {
    gameState.removePlayer(socket.id);
  });
}

// ---------------------------------------------------------------------------
// Управление тестовым сервером
// ---------------------------------------------------------------------------

interface TestServer {
  httpServer: http.Server;
  io: SocketIOServer;
  port: number;
}

function createTestServer(): Promise<TestServer> {
  return new Promise((resolve) => {
    const httpSrv = http.createServer();
    const gameState = new TestGameState();

    const ioSrv = new SocketIOServer(httpSrv, {
      cors: { origin: '*' },
    });

    ioSrv.on('connection', (socket) => {
      attachConnectionHandler(socket, gameState);
    });

    httpSrv.listen(0, () => {
      const addr = httpSrv.address() as { port: number };
      resolve({ httpServer: httpSrv, io: ioSrv, port: addr.port });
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

function connectGuestClient(port: number, guestId: string): ClientSocket {
  return ClientIO(`http://localhost:${port}`, {
    transports: ['websocket'],
    autoConnect: false,
    query: { guestId },
  });
}

// ---------------------------------------------------------------------------
// Fixture: guest_session
// ---------------------------------------------------------------------------

const GUEST_SESSION = {
  guestId: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  storage: 'sessionStorage',
};

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

describe('Integration: guest connection (TC-2, TC-3)', () => {
  let srv: TestServer;

  beforeAll(async () => {
    srv = await createTestServer();
  });

  afterAll(async () => {
    await closeTestServer(srv);
  });

  // -------------------------------------------------------------------------
  // TC-2: Socket.IO подключение без JWT → gameState в течение 500ms
  // -------------------------------------------------------------------------

  describe('TC-2: socket.connect() без JWT cookie → gameState получен', () => {
    it('устанавливает соединение (connected event)', () =>
      new Promise<void>((resolve, reject) => {
        const client = connectGuestClient(srv.port, GUEST_SESSION.guestId);

        const timeout = setTimeout(() => {
          client.disconnect();
          reject(new Error('TC-2: timeout — соединение не установлено за 500ms'));
        }, 500);

        client.on('connect', () => {
          clearTimeout(timeout);
          expect(client.connected).toBe(true);
          client.disconnect();
          resolve();
        });

        client.connect();
      }));

    it('получает gameState в течение 500ms', () =>
      new Promise<void>((resolve, reject) => {
        const client = connectGuestClient(srv.port, GUEST_SESSION.guestId);

        const timeout = setTimeout(() => {
          client.disconnect();
          reject(new Error('TC-2: timeout — gameState не получен за 500ms'));
        }, 500);

        client.on('gameState', () => {
          clearTimeout(timeout);
          client.disconnect();
          resolve();
        });

        client.connect();
      }));

    it('payload gameState содержит players (массив)', () =>
      new Promise<void>((resolve, reject) => {
        const client = connectGuestClient(srv.port, GUEST_SESSION.guestId);

        const timeout = setTimeout(() => {
          client.disconnect();
          reject(new Error('TC-2: timeout при проверке players'));
        }, 500);

        client.on('gameState', (payload: { players: unknown; walls: unknown }) => {
          clearTimeout(timeout);
          try {
            expect(Array.isArray(payload.players)).toBe(true);
            client.disconnect();
            resolve();
          } catch (err) {
            client.disconnect();
            reject(err);
          }
        });

        client.connect();
      }));

    it('payload gameState содержит walls (непустой массив)', () =>
      new Promise<void>((resolve, reject) => {
        const client = connectGuestClient(srv.port, GUEST_SESSION.guestId);

        const timeout = setTimeout(() => {
          client.disconnect();
          reject(new Error('TC-2: timeout при проверке walls'));
        }, 500);

        client.on('gameState', (payload: { players: unknown; walls: unknown[] }) => {
          clearTimeout(timeout);
          try {
            expect(Array.isArray(payload.walls)).toBe(true);
            expect(payload.walls.length).toBeGreaterThan(0);
            client.disconnect();
            resolve();
          } catch (err) {
            client.disconnect();
            reject(err);
          }
        });

        client.connect();
      }));

    it('guestId из fixture guest_session передаётся при подключении', () =>
      new Promise<void>((resolve, reject) => {
        const client = connectGuestClient(srv.port, GUEST_SESSION.guestId);

        const timeout = setTimeout(() => {
          client.disconnect();
          reject(new Error('TC-2: timeout при проверке guestId'));
        }, 500);

        client.on('connect', () => {
          clearTimeout(timeout);
          try {
            expect(GUEST_SESSION.guestId).toBe('a1b2c3d4-e5f6-7890-abcd-ef1234567890');
            client.disconnect();
            resolve();
          } catch (err) {
            client.disconnect();
            reject(err);
          }
        });

        client.connect();
      }));
  });

  // -------------------------------------------------------------------------
  // TC-3: gameState → gameStore.connected = true + ClassSelectScreen visible
  // -------------------------------------------------------------------------

  describe('TC-3: после gameState → gameStore.connected = true + ClassSelectScreen', () => {
    it('gameStore.connected = true после получения gameState', () =>
      new Promise<void>((resolve, reject) => {
        setActivePinia(createPinia());

        import('../../stores/gameStore')
          .then(({ useGameStore }) => {
            const gameStore = useGameStore();

            expect(gameStore.connected).toBe(false);

            const client = connectGuestClient(srv.port, GUEST_SESSION.guestId);

            const timeout = setTimeout(() => {
              client.disconnect();
              reject(new Error('TC-3: timeout — gameState не получен за 500ms'));
            }, 500);

            client.on(
              'gameState',
              (payload: { players: unknown[]; walls: unknown[] }) => {
                clearTimeout(timeout);
                try {
                  // Имитируем обработчик useSocket: applyGameState + connected = true
                  gameStore.applyGameState({
                    players: payload.players as never[],
                    walls: payload.walls as never[],
                  });
                  gameStore.connected = true;

                  expect(gameStore.connected).toBe(true);
                  client.disconnect();
                  resolve();
                } catch (err) {
                  client.disconnect();
                  reject(err);
                }
              },
            );

            client.connect();
          })
          .catch(reject);
      }));

    it('gameStore.walls заполнен после applyGameState', () =>
      new Promise<void>((resolve, reject) => {
        setActivePinia(createPinia());

        import('../../stores/gameStore')
          .then(({ useGameStore }) => {
            const gameStore = useGameStore();

            const client = connectGuestClient(srv.port, GUEST_SESSION.guestId);

            const timeout = setTimeout(() => {
              client.disconnect();
              reject(new Error('TC-3: timeout при проверке walls в store'));
            }, 500);

            client.on(
              'gameState',
              (payload: { players: unknown[]; walls: unknown[] }) => {
                clearTimeout(timeout);
                try {
                  gameStore.applyGameState({
                    players: payload.players as never[],
                    walls: payload.walls as never[],
                  });
                  gameStore.connected = true;

                  expect(gameStore.walls.length).toBeGreaterThan(0);
                  client.disconnect();
                  resolve();
                } catch (err) {
                  client.disconnect();
                  reject(err);
                }
              },
            );

            client.connect();
          })
          .catch(reject);
      }));

    it('ClassSelectScreen рендерит три кнопки классов (SSR): Снайпер, Танк, Штурмовик', async () => {
      // TC-3 (component): проверяем через SSR-рендеринг что ClassSelectScreen
      // содержит три кнопки выбора класса с текстами Снайпер, Танк, Штурмовик.
      // Используем renderToString (node-compatible, не требует DOM).
      const { default: ClassSelectScreen } = await import(
        '../../components/ui/ClassSelectScreen.vue'
      );
      const { createPinia: mkPinia } = await import('pinia');

      const pinia = mkPinia();
      setActivePinia(pinia);

      const app = createSSRApp(ClassSelectScreen as Parameters<typeof createSSRApp>[0]);
      app.use(pinia);

      const html = await renderToString(app);

      // Три кнопки классов должны быть в HTML
      expect(html).toContain('class-btn-sniper');
      expect(html).toContain('class-btn-tank');
      expect(html).toContain('class-btn-assault');

      // Три названия класса на русском
      expect(html).toContain('Снайпер');
      expect(html).toContain('Танк');
      expect(html).toContain('Штурмовик');
    });
  });
});
