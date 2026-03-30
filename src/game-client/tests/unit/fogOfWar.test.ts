/**
 * TC-11: Ray-casting algorithm (useFogOfWar) correctly computes the
 * visibility polygon.
 *
 * Fixture: fog_map_with_walls
 *   playerPos: {x: 400, y: 300}
 *   walls:
 *     - {x: 300, y: 200, width: 100, height: 50}   (wall-1, left of player)
 *     - {x: 500, y: 250, width:  80, height: 100}  (wall-2, right of player)
 *   mapSize: {w: 2400, h: 1800}
 *
 * Assertions (three checks from TC-11):
 *   A) Points that are geometrically behind a wall are NOT included in the
 *      visibility polygon.
 *   B) Corner vertices of wall boundaries ARE included in the polygon.
 *   C) An area that is fully open (no walls between player and that area)
 *      is completely visible (the polygon covers it).
 */

import { describe, it, expect } from 'vitest';
import { computeFogPolygon } from '../../composables/useFogOfWar';
import type { Point, MapSize } from '../../composables/useFogOfWar';
import type { Wall } from '@shared/game';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Return true when point `p` is inside the polygon defined by `vertices`
 * using the ray-casting (even/odd winding) test.
 */
function isPointInPolygon(p: Point, vertices: Point[]): boolean {
  let inside = false;
  const n = vertices.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;

    const intersects =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;

    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Return true if `p` is "close enough" to any vertex of `polygon`
 * (within `tolerance` Euclidean distance).
 */
function polygonContainsVertexNear(
  p: Point,
  polygon: Point[],
  tolerance = 2,
): boolean {
  return polygon.some(
    (v) => Math.hypot(v.x - p.x, v.y - p.y) <= tolerance,
  );
}

// ---------------------------------------------------------------------------
// Fixture — fog_map_with_walls (from plan-test.md)
// ---------------------------------------------------------------------------

const playerPos: Point = { x: 400, y: 300 };

const walls: Wall[] = [
  { x: 300, y: 200, width: 100, height: 50 },
  { x: 500, y: 250, width: 80, height: 100 },
];

const mapSize: MapSize = { w: 2400, h: 1800 };

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('TC-11: useFogOfWar.computeFogPolygon', () => {
  const polygon = computeFogPolygon(playerPos, walls, mapSize);

  it('returns a non-empty polygon with at least 4 vertices', () => {
    expect(polygon.length).toBeGreaterThanOrEqual(4);
  });

  // Check A: points behind walls must NOT be in the polygon
  it('A) points geometrically behind wall-1 are NOT in the visibility polygon', () => {
    // wall-1: {x:300, y:200, width:100, height:50} — occupies x=[300..400], y=[200..250]
    // A point directly "behind" wall-1 from the player's perspective:
    // Player is at (400, 300). Wall-1 top-edge is at y=200.
    // A point above the wall (y < 200) that is occluded:
    // Shoot a ray from player (400,300) toward (350, 150):
    //   direction: (350-400, 150-300) = (-50, -150), normalised.
    //   Ray crosses y=200 at t=100/150, x = 400 - 50*(100/150) ≈ 366.7 → inside [300..400] → occluded.
    // Pick a point clearly in the shadow (y=100, x≈360 is deep behind the wall).
    const behindWall1: Point = { x: 350, y: 100 };
    expect(isPointInPolygon(behindWall1, polygon)).toBe(false);
  });

  it('A) points geometrically behind wall-2 are NOT in the visibility polygon', () => {
    // wall-2: {x:500, y:250, width:80, height:100} — occupies x=[500..580], y=[250..350]
    // Player is at (400, 300). Ray toward (600, 300) crosses wall-2 at x=500.
    // Pick a point clearly behind wall-2: (650, 300) — occluded.
    const behindWall2: Point = { x: 650, y: 300 };
    expect(isPointInPolygon(behindWall2, polygon)).toBe(false);
  });

  // Check B: wall boundary vertices must be represented in the polygon
  it('B) corner vertices of wall-1 boundaries are included in the polygon', () => {
    // The ray-casting algorithm fires rays at each corner ±ε, so the
    // hit-point on the boundary corner should appear in the polygon.
    // We check the corners that are visible from the player.
    //
    // wall-1: {x:300, y:200, width:100, height:50} occupies x=[300..400], y=[200..250]
    // Player is at (400, 300). The visible sides of wall-1 from this position
    // are the bottom face (y=250) and the left face (x=300).
    //
    // Visible corners:
    //   (300, 250) - bottom-left: the ray toward this corner is not blocked.
    //   (400, 250) - bottom-right: directly above the player on the right edge.
    //
    // NOT visible (occluded by the wall body itself):
    //   (300, 200) - top-left: ray from (400,300) toward (300,200) passes
    //               through the wall bottom (hits at ~350,250) before reaching
    //               the top-left corner.
    //   (400, 200) - top-right: behind the wall right edge.
    const corner1: Point = { x: 300, y: 250 }; // bottom-left — visible
    const corner2: Point = { x: 400, y: 250 }; // bottom-right — visible

    // The polygon vertex should be very close to the wall corner
    // (the ray hits the wall boundary at that corner angle).
    expect(polygonContainsVertexNear(corner1, polygon, 2)).toBe(true);
    expect(polygonContainsVertexNear(corner2, polygon, 2)).toBe(true);
  });

  it('B) corner vertices of wall-2 boundaries are included in the polygon', () => {
    // wall-2 corners: (500,250), (580,250), (580,350), (500,350)
    // From player (400,300), the left face (x=500) is visible.
    const corner3: Point = { x: 500, y: 250 }; // top-left — visible
    const corner4: Point = { x: 500, y: 350 }; // bottom-left — visible

    expect(polygonContainsVertexNear(corner3, polygon, 2)).toBe(true);
    expect(polygonContainsVertexNear(corner4, polygon, 2)).toBe(true);
  });

  // Check C: an open area (no walls between player and that area) is visible
  it('C) an open area below the player (no walls) is completely visible', () => {
    // The area below the player (y > 300) to the left (x < 300) has no walls.
    // Several sample points should all be inside the polygon.
    const openAreaPoints: Point[] = [
      { x: 200, y: 400 },
      { x: 100, y: 600 },
      { x: 300, y: 500 },
    ];

    for (const p of openAreaPoints) {
      expect(
        isPointInPolygon(p, polygon),
        `Expected open-area point (${p.x},${p.y}) to be inside the visibility polygon`,
      ).toBe(true);
    }
  });

  it('C) the area directly in front of the player (left, no walls) is visible', () => {
    // To the left of the player (x < 300) at same y, no walls — should be visible.
    const openLeft: Point[] = [
      { x: 100, y: 300 },
      { x: 200, y: 300 },
    ];
    for (const p of openLeft) {
      expect(isPointInPolygon(p, polygon)).toBe(true);
    }
  });

  // Sanity: polygon points are sorted by angle from playerPos
  it('polygon vertices are sorted by angle from playerPos', () => {
    const angles = polygon.map((v) =>
      Math.atan2(v.y - playerPos.y, v.x - playerPos.x),
    );
    for (let i = 1; i < angles.length; i++) {
      expect(angles[i]).toBeGreaterThanOrEqual(angles[i - 1]);
    }
  });
});
