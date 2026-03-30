import { io, type Socket } from 'socket.io-client';
import { useGameStore } from '../stores/gameStore';
import { useAuthStore } from '../stores/authStore';
import type {
  GameStatePayload,
  GameStateDeltaPayload,
  PlayerSpawnedPayload,
  PlayerLeftPayload,
  PlayerHitPayload,
  PlayerDiedPayload,
} from '@shared/game';

/** URL for the game-server Socket.IO endpoint. */
const GAME_SERVER_URL = '/';

/** Singleton Socket.IO instance, created on first connect(). */
let socket: Socket | null = null;

/**
 * Register all server→client event handlers on the given socket.
 * Handlers dispatch incoming payloads into the Pinia stores.
 */
function registerHandlers(s: Socket): void {
  const gameStore = useGameStore();

  s.on('gameState', (payload: GameStatePayload) => {
    gameStore.applyGameState(payload);
    gameStore.connected = true;
  });

  s.on('gameStateDelta', (payload: GameStateDeltaPayload) => {
    gameStore.applyDelta(payload);
  });

  s.on('playerSpawned', (payload: PlayerSpawnedPayload) => {
    gameStore.addPlayer(payload);
  });

  s.on('playerLeft', (payload: PlayerLeftPayload) => {
    gameStore.removePlayer(payload.playerId);
  });

  s.on('playerHit', (_payload: PlayerHitPayload) => {
    // Handled by rendering layers (particles, screen shake).
    // gameStore does not track hit events directly — damage is
    // applied via gameStateDelta hp update (server-authoritative).
  });

  s.on('playerDied', (_payload: PlayerDiedPayload) => {
    // Handled by DeathOverlay component watching gameStore.
    // No direct store mutation needed here; components subscribe
    // to the playerDied event via the exported socket reference.
  });

  s.on('error', (payload: { code: string }) => {
    if (payload.code === 'ROOM_FULL') {
      gameStore.roomFull = true;
    }
  });

  s.on('disconnect', () => {
    gameStore.connected = false;
  });
}

/**
 * Establish a Socket.IO connection to game-server.
 * - In guest mode: passes guestId as a query parameter (no JWT).
 * - In authenticated mode: JWT cookie is sent automatically by the browser.
 *
 * Calling connect() a second time while the socket is already open is a no-op.
 */
function connect(): Socket {
  if (socket?.connected) {
    return socket;
  }

  const authStore = useAuthStore();

  const query: Record<string, string> = {};
  if (authStore.isGuest && authStore.guestId) {
    query['guestId'] = authStore.guestId;
  }

  socket = io(GAME_SERVER_URL, {
    query,
    withCredentials: true,
  });

  registerHandlers(socket);
  return socket;
}

/**
 * Composable providing the shared Socket.IO connection utilities.
 *
 * Usage:
 * ```ts
 * const { connect, getSocket } = useSocket();
 * const s = connect();
 * s.emit('playerJoin', { class: 'assault', name: 'Player1' });
 * ```
 */
export function useSocket() {
  return { connect, getSocket: () => socket };
}

export { connect, socket };
