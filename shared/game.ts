// =============================================================================
// Shared types — Socket.IO game events contract (INT-1)
// Used by: game-client (via @shared/game), game-server (via @shared/game)
// =============================================================================

// ---------------------------------------------------------------------------
// Base game interfaces
// ---------------------------------------------------------------------------

export interface Player {
  id: string;
  name: string;
  class: string;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
}

export interface PlayerDelta {
  id: string;
  x?: number;
  y?: number;
  angle?: number;
  hp?: number;
}

export interface Projectile {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  angle: number;
  type: string;
}

export interface Wall {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  kills: number;
}

// ---------------------------------------------------------------------------
// Client → Server event payloads
// ---------------------------------------------------------------------------

export interface PlayerJoinPayload {
  class: "sniper" | "tank" | "assault";
  name: string;
}

export interface PlayerMovePayload {
  x: number;
  y: number;
  angle: number;
}

export interface PlayerShootPayload {
  x: number;
  y: number;
  angle: number;
  type: "normal" | "sniper";
}

export interface PlayerAbilityPayload {
  class: "sniper" | "tank" | "assault";
}

export interface PlayerRespawnPayload {
  class: "sniper" | "tank" | "assault";
}

// ---------------------------------------------------------------------------
// Server → Client event payloads
// ---------------------------------------------------------------------------

export interface GameStatePayload {
  players: Player[];
  walls: Wall[];
}

export interface GameStateDeltaPayload {
  players: PlayerDelta[];
  projectiles: Projectile[];
  leaderboard: LeaderboardEntry[];
}

export interface PlayerHitPayload {
  victimId: string;
  damage: number;
  newHp: number;
  attackerId: string;
}

export interface PlayerDiedPayload {
  victimId: string;
  killerId: string;
}

export interface PlayerSpawnedPayload {
  playerId: string;
  class: string;
  x: number;
  y: number;
  hp: number;
}

export interface PlayerLeftPayload {
  playerId: string;
}
