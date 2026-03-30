import { defineStore } from 'pinia';
import type {
  Player,
  PlayerDelta,
  Projectile,
  Wall,
  LeaderboardEntry,
  GameStatePayload,
  GameStateDeltaPayload,
} from '@shared/game';

/** Local snapshot of game state (in-memory, received from game-server). */
export const useGameStore = defineStore('game', {
  state: () => ({
    /** All players currently in the game. */
    players: [] as Player[],
    /** Active projectiles. */
    projectiles: [] as Projectile[],
    /** Static walls layout (set once on gameState). */
    walls: [] as Wall[],
    /** Leaderboard sorted by kills from the server. */
    leaderboard: [] as LeaderboardEntry[],
    /** Socket.IO player ID assigned to the local player. */
    localPlayerId: null as string | null,
    /** Whether Socket.IO connection is established. */
    connected: false,
    /** True when the game room is full (error from server). */
    roomFull: false,
  }),

  actions: {
    /**
     * Apply full game state snapshot received on initial connection.
     * Overwrites players and walls arrays.
     */
    applyGameState(payload: GameStatePayload): void {
      this.players = payload.players;
      this.walls = payload.walls;
    },

    /**
     * Apply delta update (20 tps from server).
     * Merges player position/hp deltas into existing players array.
     */
    applyDelta(payload: GameStateDeltaPayload): void {
      for (const delta of payload.players) {
        this._mergePlayerDelta(delta);
      }
      this.projectiles = payload.projectiles;
      this.leaderboard = payload.leaderboard;
    },

    /**
     * Remove player from the store when they disconnect.
     * Vue reactivity will automatically remove the corresponding SVG element.
     */
    removePlayer(playerId: string): void {
      this.players = this.players.filter((p) => p.id !== playerId);
    },

    /** Merge a delta update into the matching player. */
    _mergePlayerDelta(delta: PlayerDelta): void {
      const player = this.players.find((p) => p.id === delta.id);
      if (!player) return;
      if (delta.x !== undefined) player.x = delta.x;
      if (delta.y !== undefined) player.y = delta.y;
      if (delta.angle !== undefined) player.angle = delta.angle;
      if (delta.hp !== undefined) player.hp = delta.hp;
    },
  },
});
