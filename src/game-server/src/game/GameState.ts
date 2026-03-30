// GameState — in-memory match state (players, projectiles, leaderboard)
// SSOT: Design SVC-2 § 7, § 5 | Issue #5 (TASK-17)

import type {
  Player,
  PlayerDelta,
  Projectile,
  LeaderboardEntry,
  GameStateDeltaPayload,
} from "@shared/game";

// ---------------------------------------------------------------------------
// Maximum concurrent players (REQ-27)
// ---------------------------------------------------------------------------

export const MAX_PLAYERS = 20;

// ---------------------------------------------------------------------------
// PlayerState — extends Player with server-only fields
// ---------------------------------------------------------------------------

export interface PlayerState extends Player {
  userId?: string;
  guestId?: string;
  /** Movement speed in pixels per tick (from ClassConfig) */
  speed: number;
  kills: number;
  deaths: number;
  alive: boolean;
  joinedAt: number;
  abilityCooldowns: Record<string, number>;
}

// ---------------------------------------------------------------------------
// GameState — aggregate root for Match
// ---------------------------------------------------------------------------

export class GameState {
  readonly players: Map<string, PlayerState> = new Map();
  readonly projectiles: Map<string, Projectile> = new Map();
  leaderboard: LeaderboardEntry[] = [];

  // -------------------------------------------------------------------------
  // Player management
  // -------------------------------------------------------------------------

  addPlayer(socketId: string, playerState: PlayerState): void {
    this.players.set(socketId, playerState);
  }

  removePlayer(socketId: string): void {
    this.players.delete(socketId);
  }

  getPlayer(socketId: string): PlayerState | undefined {
    return this.players.get(socketId);
  }

  getAllPlayers(): PlayerState[] {
    return Array.from(this.players.values());
  }

  // -------------------------------------------------------------------------
  // Projectile management
  // -------------------------------------------------------------------------

  addProjectile(projectile: Projectile): void {
    this.projectiles.set(projectile.id, projectile);
  }

  removeProjectile(id: string): void {
    this.projectiles.delete(id);
  }

  getAllProjectiles(): Projectile[] {
    return Array.from(this.projectiles.values());
  }

  // -------------------------------------------------------------------------
  // Leaderboard — recalculated from players sorted by kills DESC
  // Called after each player death.
  // -------------------------------------------------------------------------

  updateLeaderboard(): void {
    this.leaderboard = this.getAllPlayers()
      .sort((a, b) => b.kills - a.kills)
      .map((p) => ({ id: p.id, name: p.name, kills: p.kills }));
  }

  // -------------------------------------------------------------------------
  // buildDelta — snapshot for gameStateDelta broadcast (20 tps)
  // Returns full snapshot on every tick (delta optimisation: v0.1.0+)
  // -------------------------------------------------------------------------

  buildDelta(): GameStateDeltaPayload {
    const players: PlayerDelta[] = this.getAllPlayers().map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      angle: p.angle,
      hp: p.hp,
    }));

    return {
      players,
      projectiles: this.getAllProjectiles(),
      leaderboard: [...this.leaderboard],
    };
  }
}
