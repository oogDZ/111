import { defineStore } from 'pinia';
import type {
  Player,
  PlayerDelta,
  Projectile,
  Wall,
  LeaderboardEntry,
  GameStatePayload,
  GameStateDeltaPayload,
  PlayerSpawnedPayload,
} from '@shared/game';

/** Cooldown duration for Q-abilities in milliseconds. */
const ABILITY_COOLDOWN_MS = 5000;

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
    /**
     * True while the local player's Q-ability is on cooldown.
     * Prevents duplicate emits until the cooldown expires.
     * NOTE: this is client-side UI state only — server is authoritative.
     */
    abilityCooldownActive: false,
    /**
     * True while the Tank 1-second charge animation is in progress (TC-9).
     * Used by HUD to show charge indicator.
     */
    abilityCharging: false,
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
     * Leaderboard is sorted by kills DESC after each delta.
     */
    applyDelta(payload: GameStateDeltaPayload): void {
      for (const delta of payload.players) {
        this._mergePlayerDelta(delta);
      }
      this.projectiles = payload.projectiles;
      this.leaderboard = [...payload.leaderboard].sort((a, b) => b.kills - a.kills);
    },

    /**
     * Remove player from the store when they disconnect.
     * Vue reactivity will automatically remove the corresponding SVG element.
     */
    removePlayer(playerId: string): void {
      this.players = this.players.filter((p) => p.id !== playerId);
    },

    /**
     * Add or update a player when they spawn/respawn.
     * If a player with the same id already exists, it is replaced.
     */
    addPlayer(payload: PlayerSpawnedPayload): void {
      const spawned: Player = {
        id: payload.playerId,
        name: '',
        class: payload.class,
        x: payload.x,
        y: payload.y,
        angle: 0,
        hp: payload.hp,
        maxHp: payload.hp,
      };
      const index = this.players.findIndex((p) => p.id === payload.playerId);
      if (index !== -1) {
        this.players[index] = spawned;
      } else {
        this.players.push(spawned);
      }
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

    /**
     * Start the Q-ability cooldown timer.
     * Sets abilityCooldownActive = true; clears after ABILITY_COOLDOWN_MS.
     * Client-side only — does not affect server-side cooldown logic.
     */
    triggerAbilityCooldown(): void {
      this.abilityCooldownActive = true;
      setTimeout(() => {
        this.abilityCooldownActive = false;
      }, ABILITY_COOLDOWN_MS);
    },
  },
});
