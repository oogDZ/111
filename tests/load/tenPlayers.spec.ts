import { io, Socket } from 'socket.io-client';
import type {
  GameStatePayload,
  GameStateDeltaPayload,
  PlayerMovePayload,
} from '../../shared/game';

// Fixture e2e_load_10_players: TC-68 (STS-10, REQ-22, REQ-27, INT-1)
const FIXTURE = {
  playerCount: 10,
  testDurationMs: 60_000,
  maxLatencyMs: 100,
  minTicksPerSecond: 18,
  actionIntervalMs: 100,
};

const GAME_SERVER_URL = process.env.GAME_SERVER_URL ?? 'http://localhost:3000';

/**
 * Подождать заданное число миллисекунд.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Ожидать Socket.IO событие с таймаутом.
 */
function waitForEvent<T = unknown>(socket: Socket, eventName: string, timeoutMs = 10_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout ${timeoutMs}ms exceeded waiting for "${eventName}"`));
    }, timeoutMs);

    socket.once(eventName, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

/**
 * Подключить одного гостевого Socket.IO клиента.
 */
function connectGuest(guestId: string): Socket {
  return io(GAME_SERVER_URL, {
    query: { guestId },
    transports: ['websocket'],
  });
}

/**
 * TC-68: 10 одновременных игроков — измерение latency gameStateDelta за 60 секунд.
 */
async function runLoadTest(): Promise<void> {
  const sockets: Socket[] = [];
  const latenciesByClient: number[][] = Array.from({ length: FIXTURE.playerCount }, () => []);
  const deltaCounts: number[] = new Array(FIXTURE.playerCount).fill(0);

  console.log(`[TC-68] Подключение ${FIXTURE.playerCount} клиентов...`);

  // 58.1 — одновременное подключение 10 гостевых клиентов
  const connectPromises = Array.from({ length: FIXTURE.playerCount }, (_, idx) => {
    const guestId = `e2e-load-player-${idx + 1}`;
    const socket = connectGuest(guestId);
    sockets.push(socket);

    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Connect timeout for ${guestId}`)), 10_000);
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  });

  await Promise.all(connectPromises);
  console.log(`[TC-68] Все ${FIXTURE.playerCount} клиентов подключены`);

  // 58.1 — каждый отправляет playerJoin и ждёт gameState
  const joinPromises = sockets.map((socket, idx) => {
    const joinPromise = waitForEvent<GameStatePayload>(socket, 'gameState');
    socket.emit('playerJoin', {
      class: 'assault',
      name: `Player_${idx + 1}`,
    });
    return joinPromise;
  });

  await Promise.all(joinPromises);
  console.log('[TC-68] Все клиенты получили gameState, запуск игрового цикла...');

  // 58.2 — навесить слушатели на gameStateDelta с измерением latency
  sockets.forEach((socket, clientIdx) => {
    socket.on('gameStateDelta', (_data: GameStateDeltaPayload) => {
      const latency = Date.now() - sentTimestamps[clientIdx];
      latenciesByClient[clientIdx].push(latency);
      deltaCounts[clientIdx]++;
    });
  });

  // Хранить timestamp последней отправки playerMove для каждого клиента
  const sentTimestamps: number[] = new Array(FIXTURE.playerCount).fill(Date.now());

  // 58.2 — 60-секундный игровой цикл: каждый клиент отправляет playerMove каждые 100ms
  let position = 0;
  const intervalId = setInterval(() => {
    position = (position + 5) % 2400;
    sockets.forEach((socket, idx) => {
      if (!socket.connected) return;
      sentTimestamps[idx] = Date.now();
      const movePayload: PlayerMovePayload = {
        x: position,
        y: 300 + idx * 50,
        angle: 0,
      };
      socket.emit('playerMove', movePayload);
    });
  }, FIXTURE.actionIntervalMs);

  await sleep(FIXTURE.testDurationMs);
  clearInterval(intervalId);

  console.log('[TC-68] Игровой цикл завершён, анализ метрик...');

  // 58.3 — рассчитать и проверить метрики
  let allLatencies: number[] = [];
  for (const clientLatencies of latenciesByClient) {
    allLatencies = allLatencies.concat(clientLatencies);
  }

  const totalDeltas = deltaCounts.reduce((sum, count) => sum + count, 0);
  const avgDeltasPerClient = totalDeltas / FIXTURE.playerCount;
  const realTickRate = avgDeltasPerClient / (FIXTURE.testDurationMs / 1000);

  const minLatency = allLatencies.length > 0 ? Math.min(...allLatencies) : 0;
  const maxLatency = allLatencies.length > 0 ? Math.max(...allLatencies) : 0;
  const avgLatency =
    allLatencies.length > 0 ? allLatencies.reduce((a, b) => a + b, 0) / allLatencies.length : 0;

  console.log(`[TC-68] Latency: min=${minLatency}ms, avg=${avgLatency.toFixed(1)}ms, max=${maxLatency}ms`);
  console.log(`[TC-68] Tick rate: ${realTickRate.toFixed(1)} tps (требуется >= ${FIXTURE.minTicksPerSecond} tps)`);
  console.log(`[TC-68] Всего измерений latency: ${allLatencies.length}`);

  // Отключить всех клиентов
  sockets.forEach((socket) => socket.disconnect());

  // 58.3 — проверка max latency < 100ms для всех клиентов
  if (maxLatency >= FIXTURE.maxLatencyMs) {
    throw new Error(
      `[TC-68] FAIL: max latency ${maxLatency}ms >= ${FIXTURE.maxLatencyMs}ms (требуется < ${FIXTURE.maxLatencyMs}ms)`,
    );
  }

  // 58.3 — проверка tick rate >= 18 tps
  if (realTickRate < FIXTURE.minTicksPerSecond) {
    throw new Error(
      `[TC-68] FAIL: tick rate ${realTickRate.toFixed(1)} tps < ${FIXTURE.minTicksPerSecond} tps`,
    );
  }

  console.log('[TC-68] PASS: все метрики в норме');
}

// Запуск теста (standalone, без test runner)
runLoadTest().catch((err: Error) => {
  console.error('[TC-68] ERROR:', err.message);
  process.exit(1);
});
