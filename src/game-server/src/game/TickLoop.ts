// TickLoop — fixed game tick at 20 tps (50ms interval)
// SSOT: Design SVC-2 § 4 | Issue #22 (TASK-20)
//
// Responsibilities per tick:
//   1. PhysicsEngine.processTick  → move projectiles, detect collisions → HitResult[]
//   2. Apply HitResults           → update HP, detect deaths, update leaderboard
//   3. Emit playerHit / playerDied broadcasts (if any)
//   4. Tick ability cooldowns     → decrement abilityCooldowns
//   5. io.emit('gameStateDelta')  → broadcast delta to all connected clients

import type { Server as SocketIOServer } from "socket.io";
import { processTick } from "./PhysicsEngine";
import { WALLS } from "./MapConfig";
import type { GameState, PlayerState } from "./GameState";
import type {
  PlayerHitPayload,
  PlayerDiedPayload,
} from "@shared/game";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TICK_INTERVAL_MS = 50;

// ---------------------------------------------------------------------------
// TickLoop
// ---------------------------------------------------------------------------

export class TickLoop {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private tickCount = 0;
  private lastTickAt: number = Date.now();

  // Optional: populated by start(gameState, io)
  private gameState: GameState | null = null;
  private io: SocketIOServer | null = null;

  /**
   * Start the tick loop.
   *
   * @param gameState - in-memory match state (optional; without it, tick is a no-op)
   * @param io        - Socket.IO server for broadcasting (optional)
   */
  start(gameState?: GameState, io?: SocketIOServer): void {
    if (this.intervalId !== null) {
      return;
    }
    if (gameState !== undefined) {
      this.gameState = gameState;
    }
    if (io !== undefined) {
      this.io = io;
    }
    this.lastTickAt = Date.now();
    this.intervalId = setInterval(() => {
      this.tick();
    }, TICK_INTERVAL_MS);
  }

  stop(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  getTickCount(): number {
    return this.tickCount;
  }

  getLastTickAt(): number {
    return this.lastTickAt;
  }

  // ---------------------------------------------------------------------------
  // tick — one game step (called every 50ms)
  // ---------------------------------------------------------------------------

  private tick(): void {
    const now = Date.now();
    const dt = (now - this.lastTickAt) / 1000; // seconds since last tick
    this.lastTickAt = now;
    this.tickCount += 1;

    if (this.gameState === null || this.io === null) {
      // No game state yet — just count ticks (used in bare tests)
      return;
    }

    const gameState = this.gameState;
    const io = this.io;

    // ------------------------------------------------------------------
    // Step 1: physics — move projectiles, detect collisions
    // ------------------------------------------------------------------

    const hits = processTick(gameState, WALLS, dt);

    // ------------------------------------------------------------------
    // Step 2 + 3: apply damage, detect deaths, broadcast playerHit/playerDied
    // ------------------------------------------------------------------

    for (const hit of hits) {
      const victim = gameState.getPlayer(hit.victimId);
      if (victim === undefined || !victim.alive) {
        continue;
      }

      // Apply damage (HP must not go below 0 — invariant)
      victim.hp = Math.max(0, victim.hp - hit.damage);

      const hitPayload: PlayerHitPayload = {
        victimId: hit.victimId,
        damage: hit.damage,
        newHp: victim.hp,
        attackerId: hit.attackerId,
      };
      io.emit("playerHit", hitPayload);

      if (victim.hp <= 0) {
        this.handleDeath(victim, hit.attackerId, io, gameState);
      }
    }

    // ------------------------------------------------------------------
    // Step 4: tick ability cooldowns (decrement by elapsed ms)
    // ------------------------------------------------------------------

    const elapsedMs = dt * 1000;

    for (const player of gameState.getAllPlayers()) {
      for (const key of Object.keys(player.abilityCooldowns)) {
        const remaining = (player.abilityCooldowns[key] ?? 0) - elapsedMs;
        player.abilityCooldowns[key] = Math.max(0, remaining);
      }
    }

    // ------------------------------------------------------------------
    // Step 5: broadcast gameStateDelta to all clients
    // ------------------------------------------------------------------

    io.emit("gameStateDelta", gameState.buildDelta());
  }

  // ---------------------------------------------------------------------------
  // handleDeath — fix death, credit kill, update leaderboard, broadcast
  // ---------------------------------------------------------------------------

  private handleDeath(
    victim: PlayerState,
    killerId: string,
    io: SocketIOServer,
    gameState: GameState,
  ): void {
    victim.alive = false;
    victim.deaths += 1;

    const killer = gameState.getPlayer(killerId);
    if (killer !== undefined) {
      killer.kills += 1;
    }

    gameState.updateLeaderboard();

    const diedPayload: PlayerDiedPayload = {
      victimId: victim.id,
      killerId,
    };
    io.emit("playerDied", diedPayload);
  }
}
