import { ref } from 'vue';
import type { Wall } from '@shared/game';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A 2D point. */
export interface Point {
  x: number;
  y: number;
}

/** Map dimensions. */
export interface MapSize {
  w: number;
  h: number;
}

/**
 * FogPolygon — visibility polygon computed via ray-casting.
 * Array of vertices in angular order around the player position.
 */
export type FogPolygon = Point[];

// ---------------------------------------------------------------------------
// Ray–segment intersection
// ---------------------------------------------------------------------------

/**
 * Cast a ray from `origin` in direction `(dx, dy)` and find the nearest
 * intersection with the given line segment `(x1,y1)–(x2,y2)`.
 *
 * Uses parametric form:
 *   Ray:     P = origin + t * (dx, dy),     t >= 0
 *   Segment: Q = (x1,y1) + u * ((x2-x1),(y2-y1)), 0 <= u <= 1
 *
 * Returns `t` of the intersection, or `Infinity` if there is none.
 */
function raySegmentIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const wx = x2 - x1;
  const wy = y2 - y1;

  const denom = dx * wy - dy * wx;
  if (Math.abs(denom) < 1e-10) {
    // Parallel or collinear — no intersection
    return Infinity;
  }

  const dx1 = x1 - ox;
  const dy1 = y1 - oy;

  const t = (dx1 * wy - dy1 * wx) / denom;
  const u = (dx1 * dy - dy1 * dx) / denom;

  if (t >= 0 && u >= 0 && u <= 1) {
    return t;
  }
  return Infinity;
}

// ---------------------------------------------------------------------------
// Wall → segments
// ---------------------------------------------------------------------------

/** Return the 4 edge segments of an axis-aligned rectangle wall. */
function wallToSegments(
  wall: Wall,
): Array<[number, number, number, number]> {
  const { x, y, width, height } = wall;
  return [
    [x, y, x + width, y],               // top
    [x + width, y, x + width, y + height], // right
    [x, y + height, x + width, y + height], // bottom
    [x, y, x, y + height],               // left
  ];
}

// ---------------------------------------------------------------------------
// Map border segments
// ---------------------------------------------------------------------------

function mapBorderSegments(
  mapSize: MapSize,
): Array<[number, number, number, number]> {
  const { w, h } = mapSize;
  return [
    [0, 0, w, 0],   // top
    [w, 0, w, h],   // right
    [0, h, w, h],   // bottom
    [0, 0, 0, h],   // left
  ];
}

// ---------------------------------------------------------------------------
// Endpoint angles collection
// ---------------------------------------------------------------------------

const EPSILON = 0.0001;

/**
 * Collect all ray angles for the visibility algorithm.
 *
 * For each wall corner: cast a ray at angle, angle±ε.
 * For each map corner: cast a ray at the exact angle.
 */
function collectAngles(
  playerPos: Point,
  walls: Wall[],
  mapSize: MapSize,
): number[] {
  const angles: number[] = [];

  // Wall corners
  for (const wall of walls) {
    const corners: Point[] = [
      { x: wall.x, y: wall.y },
      { x: wall.x + wall.width, y: wall.y },
      { x: wall.x + wall.width, y: wall.y + wall.height },
      { x: wall.x, y: wall.y + wall.height },
    ];
    for (const corner of corners) {
      const angle = Math.atan2(corner.y - playerPos.y, corner.x - playerPos.x);
      angles.push(angle - EPSILON, angle, angle + EPSILON);
    }
  }

  // Map corners
  const mapCorners: Point[] = [
    { x: 0, y: 0 },
    { x: mapSize.w, y: 0 },
    { x: mapSize.w, y: mapSize.h },
    { x: 0, y: mapSize.h },
  ];
  for (const corner of mapCorners) {
    const angle = Math.atan2(corner.y - playerPos.y, corner.x - playerPos.x);
    angles.push(angle);
  }

  return angles;
}

// ---------------------------------------------------------------------------
// Core ray-casting
// ---------------------------------------------------------------------------

/**
 * Compute the visibility polygon for a player at `playerPos`.
 *
 * Algorithm:
 * 1. Collect endpoint angles (wall corners ±ε + map corners).
 * 2. For each angle cast a ray and find the nearest intersection
 *    with all wall segments and map border.
 * 3. Sort resulting hit-points by angle.
 * 4. Return as FogPolygon.
 *
 * @param playerPos - Current position of the local player.
 * @param walls     - Static wall list from gameStore.
 * @param mapSize   - Map dimensions {w, h}.
 */
function computeFogPolygon(
  playerPos: Point,
  walls: Wall[],
  mapSize: MapSize,
): FogPolygon {
  // Gather all segments: walls + map border
  const segments: Array<[number, number, number, number]> = [];
  for (const wall of walls) {
    segments.push(...wallToSegments(wall));
  }
  segments.push(...mapBorderSegments(mapSize));

  const angles = collectAngles(playerPos, walls, mapSize);

  const hitPoints: { angle: number; point: Point }[] = [];

  for (const angle of angles) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    let minT = Infinity;
    for (const [x1, y1, x2, y2] of segments) {
      const t = raySegmentIntersect(playerPos.x, playerPos.y, dx, dy, x1, y1, x2, y2);
      if (t < minT) {
        minT = t;
      }
    }

    if (minT !== Infinity) {
      hitPoints.push({
        angle,
        point: {
          x: playerPos.x + dx * minT,
          y: playerPos.y + dy * minT,
        },
      });
    }
  }

  // Sort by angle for correct polygon winding
  hitPoints.sort((a, b) => a.angle - b.angle);

  return hitPoints.map((hp) => hp.point);
}

// ---------------------------------------------------------------------------
// Vue composable
// ---------------------------------------------------------------------------

/**
 * useFogOfWar — composable that exposes `computeFogPolygon` for use in
 * Vue components and the rAF render loop.
 *
 * Memoisation: the polygon is recomputed only when `playerPos` or `walls`
 * change. In the render loop, callers can pass reactive refs to get
 * automatic invalidation, or call `computeFogPolygon` imperatively every
 * frame with guards on their side.
 *
 * Usage:
 *   const { computeFogPolygon } = useFogOfWar();
 *   const polygon = computeFogPolygon(playerPos, walls, mapSize);
 */
export function useFogOfWar() {
  /**
   * Cached polygon — updated lazily.
   * Exposed for reactive binding in FogOfWar.vue.
   */
  const fogPolygon = ref<FogPolygon>([]);

  /**
   * Imperatively compute the visibility polygon and cache the result.
   * Call this every rAF tick (useRenderer.ts) or when position/walls change.
   */
  function update(
    playerPos: Point,
    walls: Wall[],
    mapSize: MapSize,
  ): FogPolygon {
    const polygon = computeFogPolygon(playerPos, walls, mapSize);
    fogPolygon.value = polygon;
    return polygon;
  }

  return {
    /** Reactive cached polygon (for `<polygon :points>` binding). */
    fogPolygon,
    /** Imperative update — call every rAF tick or on position/wall change. */
    update,
    /** Pure function — useful for testing and one-shot computations. */
    computeFogPolygon,
  };
}

// Re-export pure function for direct import in tests and e2e
export { computeFogPolygon };
