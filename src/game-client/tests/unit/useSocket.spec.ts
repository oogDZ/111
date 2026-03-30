/**
 * TC-2: Socket.IO клиент подключается к game-server с guestId без JWT cookie;
 *       соединение устанавливается и приходит событие gameState.
 * TC-12: При получении gameStateDelta Pinia store обновляется,
 *        позиции игроков интерполируются между тиками.
 * TC-15: Получение playerLeft({playerId}) удаляет игрока из store.
 * TC-16: applyDelta с leaderboard_state → store.leaderboard отсортирован
 *        по kills DESC.
 */
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useGameStore } from '../../stores/gameStore';
import { useAuthStore } from '../../stores/authStore';
import type {
  GameStatePayload,
  GameStateDeltaPayload,
  Player,
} from '@shared/game';

// ---------------------------------------------------------------------------
// Mock socket.io-client
// ---------------------------------------------------------------------------

/** Map of registered event handlers on the mock socket. */
const mockHandlers: Record<string, (payload: unknown) => void> = {};

/** Captured query options passed to io(). */
let capturedQuery: Record<string, string> = {};

const mockSocket = {
  connected: false,
  on: vi.fn((event: string, handler: (payload: unknown) => void) => {
    mockHandlers[event] = handler;
  }),
  emit: vi.fn(),
  disconnect: vi.fn(),
};

vi.mock('socket.io-client', () => ({
  io: vi.fn((url: string, opts?: { query?: Record<string, string> }) => {
    capturedQuery = opts?.query ?? {};
    mockSocket.connected = true;
    return mockSocket;
  }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Simulate an incoming server event on the mock socket. */
function emitServerEvent(event: string, payload: unknown): void {
  const handler = mockHandlers[event];
  if (handler) handler(payload);
}

// ---------------------------------------------------------------------------
// Fixtures (from plan-test.md)
// ---------------------------------------------------------------------------

/** guest_session fixture */
const GUEST_ID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

/** Initial gameState received from server (full snapshot). */
const GAME_STATE: GameStatePayload = {
  players: [
    { id: 'p1', name: 'Player1', class: 'assault', x: 400, y: 300, angle: 0, hp: 100, maxHp: 100 },
    { id: 'p2', name: 'Player2', class: 'sniper', x: 200, y: 150, angle: 1.5, hp: 80, maxHp: 100 },
  ],
  walls: [{ x: 0, y: 0, width: 50, height: 200 }],
};

/** game_state_delta fixture */
const GAME_STATE_DELTA: GameStateDeltaPayload = {
  players: [{ id: 'p1', x: 405, y: 302, hp: 90 }],
  projectiles: [{ id: 'proj1', ownerId: 'p2', x: 350, y: 280, angle: 0.2, type: 'normal' }],
  leaderboard: [{ id: 'p2', name: 'Player2', kills: 1 }],
};

/** leaderboard_state fixture — unsorted on purpose */
const LEADERBOARD_STATE: GameStateDeltaPayload = {
  players: [],
  projectiles: [],
  leaderboard: [
    { id: 'p1', name: 'Player1', kills: 1 },
    { id: 'p2', name: 'Player2', kills: 3 },
    { id: 'p3', name: 'Player3', kills: 0 },
  ],
};

/** player_left_event fixture */
const PLAYER_LEFT_PLAYLOAD = { playerId: 'p2' };

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(async () => {
  // Reset Pinia
  setActivePinia(createPinia());
  sessionStorage.clear();

  // Reset mock state
  Object.keys(mockHandlers).forEach((k) => {
    delete mockHandlers[k];
  });
  capturedQuery = {};
  mockSocket.connected = false;
  (mockSocket.on as Mock).mockClear();
  (mockSocket.emit as Mock).mockClear();
  (mockSocket.disconnect as Mock).mockClear();

  // Re-import useSocket fresh each test (reset singleton)
  vi.resetModules();
});

// ---------------------------------------------------------------------------
// TC-2: Guest connection — guestId passed to io(), gameState received
// ---------------------------------------------------------------------------

describe('TC-2: guest connection', () => {
  it('passes guestId as query parameter when connecting in guest mode', async () => {
    const { io } = await import('socket.io-client');
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();

    expect(io).toHaveBeenCalledOnce();
    expect(capturedQuery['guestId']).toBe(GUEST_ID);
  });

  it('sets gameStore.connected = true when gameState event is received', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();

    const gameStore = useGameStore();
    expect(gameStore.connected).toBe(false);

    emitServerEvent('gameState', GAME_STATE);

    expect(gameStore.connected).toBe(true);
  });

  it('populates gameStore.players and walls from gameState event', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();

    emitServerEvent('gameState', GAME_STATE);

    const gameStore = useGameStore();
    expect(gameStore.players).toHaveLength(2);
    expect(gameStore.walls).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// TC-12: gameStateDelta updates store (positions and projectiles)
// ---------------------------------------------------------------------------

describe('TC-12: gameStateDelta updates store', () => {
  it('merges player position delta into the players array', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();

    // First populate store with a full gameState
    emitServerEvent('gameState', GAME_STATE);

    const gameStore = useGameStore();
    const playerBefore = gameStore.players.find((p: Player) => p.id === 'p1')!;
    expect(playerBefore.x).toBe(400);
    expect(playerBefore.y).toBe(300);

    // Now apply a delta
    emitServerEvent('gameStateDelta', GAME_STATE_DELTA);

    const playerAfter = gameStore.players.find((p: Player) => p.id === 'p1')!;
    expect(playerAfter.x).toBe(405);
    expect(playerAfter.y).toBe(302);
    expect(playerAfter.hp).toBe(90);
  });

  it('updates projectiles array from gameStateDelta', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();
    emitServerEvent('gameState', GAME_STATE);
    emitServerEvent('gameStateDelta', GAME_STATE_DELTA);

    const gameStore = useGameStore();
    expect(gameStore.projectiles).toHaveLength(1);
    expect(gameStore.projectiles[0].id).toBe('proj1');
  });

  it('interpolation: applying two deltas moves position toward target', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();
    emitServerEvent('gameState', GAME_STATE);

    const gameStore = useGameStore();

    // Delta 1: move p1 to (405, 302)
    const delta1: GameStateDeltaPayload = {
      players: [{ id: 'p1', x: 405, y: 302 }],
      projectiles: [],
      leaderboard: [],
    };
    emitServerEvent('gameStateDelta', delta1);

    // Delta 2: move p1 further to (410, 305)
    const delta2: GameStateDeltaPayload = {
      players: [{ id: 'p1', x: 410, y: 305 }],
      projectiles: [],
      leaderboard: [],
    };
    emitServerEvent('gameStateDelta', delta2);

    const player = gameStore.players.find((p: Player) => p.id === 'p1')!;
    // After two deltas position is at the latest server target
    expect(player.x).toBe(410);
    expect(player.y).toBe(305);
  });
});

// ---------------------------------------------------------------------------
// TC-15: playerLeft removes player from store
// ---------------------------------------------------------------------------

describe('TC-15: playerLeft removes player from store', () => {
  it('removes the player with matching playerId from gameStore.players', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();
    emitServerEvent('gameState', GAME_STATE);

    const gameStore = useGameStore();
    expect(gameStore.players.some((p: Player) => p.id === 'p2')).toBe(true);

    emitServerEvent('playerLeft', PLAYER_LEFT_PLAYLOAD);

    expect(gameStore.players.some((p: Player) => p.id === 'p2')).toBe(false);
  });

  it('keeps other players in the store after playerLeft', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();
    emitServerEvent('gameState', GAME_STATE);
    emitServerEvent('playerLeft', PLAYER_LEFT_PLAYLOAD);

    const gameStore = useGameStore();
    expect(gameStore.players).toHaveLength(1);
    expect(gameStore.players[0].id).toBe('p1');
  });
});

// ---------------------------------------------------------------------------
// TC-16: leaderboard sorted by kills DESC after applyDelta
// ---------------------------------------------------------------------------

describe('TC-16: leaderboard sorted by kills DESC', () => {
  it('sorts leaderboard by kills descending after gameStateDelta', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();
    emitServerEvent('gameState', GAME_STATE);
    emitServerEvent('gameStateDelta', LEADERBOARD_STATE);

    const gameStore = useGameStore();
    const kills = gameStore.leaderboard.map((e) => e.kills);
    expect(kills).toEqual([3, 1, 0]);
  });

  it('first entry in leaderboard has the highest kills', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();
    emitServerEvent('gameState', GAME_STATE);
    emitServerEvent('gameStateDelta', LEADERBOARD_STATE);

    const gameStore = useGameStore();
    expect(gameStore.leaderboard[0].name).toBe('Player2');
    expect(gameStore.leaderboard[0].kills).toBe(3);
  });

  it('does not mutate the original leaderboard payload', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();
    emitServerEvent('gameState', GAME_STATE);

    const originalOrder = LEADERBOARD_STATE.leaderboard.map((e) => e.id);
    emitServerEvent('gameStateDelta', LEADERBOARD_STATE);

    // Original payload array should not be mutated
    expect(LEADERBOARD_STATE.leaderboard.map((e) => e.id)).toEqual(originalOrder);
  });
});

// ---------------------------------------------------------------------------
// ROOM_FULL error handling
// ---------------------------------------------------------------------------

describe('error: ROOM_FULL', () => {
  it('sets gameStore.roomFull = true when error ROOM_FULL is received', async () => {
    const { connect } = await import('../../composables/useSocket');

    const authStore = useAuthStore();
    authStore.guestId = GUEST_ID;
    authStore.isGuest = true;

    connect();

    const gameStore = useGameStore();
    expect(gameStore.roomFull).toBe(false);

    emitServerEvent('error', { code: 'ROOM_FULL' });

    expect(gameStore.roomFull).toBe(true);
  });
});
