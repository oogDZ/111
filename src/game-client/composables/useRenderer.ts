import { ref, reactive } from 'vue';
import { useGameStore } from '../stores/gameStore';
import { useFogOfWar } from './useFogOfWar';
import type { Point } from './useFogOfWar';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Server tick interval in milliseconds (20 tps). */
const TICK_MS = 50;

/** Viewport width in pixels (matches GameCanvas). */
const VIEWPORT_W = 800;

/** Viewport height in pixels (matches GameCanvas). */
const VIEWPORT_H = 600;

/** Full map width in pixels. */
const MAP_W = 2400;

/** Full map height in pixels. */
const MAP_H = 1800;

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

/**
 * Clamp `value` to [min, max].
 */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Compute camera top-left position so the viewport is centred on `playerPos`.
 *
 * cameraX = clamp(playerX - VIEWPORT_W/2, 0, MAP_W - VIEWPORT_W)
 * cameraY = clamp(playerY - VIEWPORT_H/2, 0, MAP_H - VIEWPORT_H)
 *
 * @param playerPos - World position of the local player.
 * @returns Camera top-left {x, y} in world coordinates.
 */
export function computeCamera(playerPos: Point): Point {
  return {
    x: clamp(playerPos.x - VIEWPORT_W / 2, 0, MAP_W - VIEWPORT_W),
    y: clamp(playerPos.y - VIEWPORT_H / 2, 0, MAP_H - VIEWPORT_H),
  };
}

// ---------------------------------------------------------------------------
// Interpolation
// ---------------------------------------------------------------------------

/**
 * Interpolated snapshot of a player's visual position.
 * Kept separately from gameStore so the store stays server-authoritative.
 */
export interface InterpolatedPlayer {
  id: string;
  x: number;
  y: number;
  angle: number;
}

/**
 * Previous server-tick positions used as the interpolation start.
 * Key: player id.
 */
const prevPositions = new Map<string, { x: number; y: number; angle: number }>();

/**
 * Timestamp of the last server delta applied to prevPositions.
 * -1 means no tick has been received yet (interpolation disabled).
 * Used to calculate `alpha` within a tick interval.
 */
let lastTickTime = -1;

/**
 * Notify the renderer that a new server tick arrived so interpolation
 * restarts from the current store positions.
 *
 * Call this from useSocket.ts after applying gameStateDelta.
 */
export function notifyTick(): void {
  const gameStore = useGameStore();
  lastTickTime = performance.now();
  for (const player of gameStore.players) {
    prevPositions.set(player.id, { x: player.x, y: player.y, angle: player.angle });
  }
}

/**
 * Reset interpolation state (previous positions and tick timestamp).
 * Intended for use in unit tests to prevent state leaking between cases.
 */
export function _resetInterpolationState(): void {
  prevPositions.clear();
  lastTickTime = -1;
}

/**
 * Interpolate all players between their previous tick position and the
 * current server position stored in gameStore.
 *
 * @param now - Current timestamp from rAF callback (performance.now()).
 * @returns Array of interpolated player positions for the current frame.
 */
export function interpolatePlayers(now: number): InterpolatedPlayer[] {
  const gameStore = useGameStore();
  const alpha = lastTickTime < 0 ? 1 : clamp((now - lastTickTime) / TICK_MS, 0, 1);

  return gameStore.players.map((player) => {
    const prev = prevPositions.get(player.id);
    if (!prev) {
      return { id: player.id, x: player.x, y: player.y, angle: player.angle };
    }

    // Interpolate angle taking the shortest arc.
    let dAngle = player.angle - prev.angle;
    if (dAngle > Math.PI) dAngle -= 2 * Math.PI;
    if (dAngle < -Math.PI) dAngle += 2 * Math.PI;

    return {
      id: player.id,
      x: prev.x + (player.x - prev.x) * alpha,
      y: prev.y + (player.y - prev.y) * alpha,
      angle: prev.angle + dAngle * alpha,
    };
  });
}

// ---------------------------------------------------------------------------
// Composable
// ---------------------------------------------------------------------------

/** Map dimensions exposed to other composables (FogOfWar, SvgLayer). */
export const MAP_SIZE = { w: MAP_W, h: MAP_H } as const;

/**
 * useRenderer — manages the requestAnimationFrame render loop.
 *
 * Responsibilities:
 *   - Run a 60-fps rAF loop.
 *   - Interpolate player positions between server ticks (TICK_MS = 50ms).
 *   - Track camera position (viewport centred on local player, clamped).
 *   - Expose reactive state consumed by rendering layers.
 *
 * Usage:
 * ```ts
 * const { start, stop, camera, interpolatedPlayers } = useRenderer();
 * onMounted(() => start());
 * onUnmounted(() => stop());
 * ```
 */
export function useRenderer() {
  const gameStore = useGameStore();
  const { update: updateFog, fogPolygon } = useFogOfWar();

  /** Reactive camera position (top-left of viewport in world coordinates). */
  const camera = reactive<Point>({ x: 0, y: 0 });

  /**
   * Interpolated player positions for the current frame.
   * Updated on every rAF tick before components render.
   */
  const interpolatedPlayers = ref<InterpolatedPlayer[]>([]);

  /** rAF handle; 0 means loop is stopped. */
  let rafId = 0;

  /** Whether the rAF loop is currently running. */
  const running = ref(false);

  /**
   * Execute one frame: interpolate positions, update camera, update fog.
   *
   * @param now - DOMHighResTimeStamp from requestAnimationFrame.
   */
  function tick(now: number): void {
    // Interpolate player positions.
    interpolatedPlayers.value = interpolatePlayers(now);

    // Find local player interpolated position for camera.
    const localId = gameStore.localPlayerId;
    const localInterp = localId
      ? interpolatedPlayers.value.find((p) => p.id === localId)
      : undefined;

    if (localInterp) {
      const cam = computeCamera(localInterp);
      camera.x = cam.x;
      camera.y = cam.y;

      // Update fog-of-war polygon from local player's interpolated position.
      updateFog({ x: localInterp.x, y: localInterp.y }, gameStore.walls, MAP_SIZE);
    }

    rafId = requestAnimationFrame(tick);
  }

  /**
   * Start the rAF loop.
   * Calling start() while already running is a no-op.
   */
  function start(): void {
    if (running.value) return;
    running.value = true;
    rafId = requestAnimationFrame(tick);
  }

  /**
   * Stop the rAF loop and cancel any pending animation frame.
   */
  function stop(): void {
    if (rafId !== 0) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    running.value = false;
  }

  return {
    /** Reactive camera top-left world position. */
    camera,
    /** Reactive array of interpolated player positions per frame. */
    interpolatedPlayers,
    /** Whether the loop is currently active. */
    running,
    /** Start the render loop. */
    start,
    /** Stop the render loop. */
    stop,
    /** Fog-of-war polygon (reactive, updated each tick). */
    fogPolygon,
  };
}
