/**
 * TC-12: Interpolation of player positions between server ticks.
 * TC-17: Camera viewport centred on local player, clamped to map bounds.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useGameStore } from '../../stores/gameStore';
import {
  computeCamera,
  interpolatePlayers,
  notifyTick,
  MAP_SIZE,
  _resetInterpolationState,
} from '../../composables/useRenderer';

// ---------------------------------------------------------------------------
// TC-17: computeCamera — viewport clamping
// ---------------------------------------------------------------------------

describe('TC-17: computeCamera', () => {
  it('centres camera on player when far from edges', () => {
    const cam = computeCamera({ x: 1200, y: 900 });
    // centred: 1200-400=800, 900-300=600
    expect(cam.x).toBe(800);
    expect(cam.y).toBe(600);
  });

  it('clamps camera to left/top edge (player near origin)', () => {
    const cam = computeCamera({ x: 100, y: 80 });
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(0);
  });

  it('clamps camera to right/bottom edge (player near map end)', () => {
    const cam = computeCamera({ x: MAP_SIZE.w - 10, y: MAP_SIZE.h - 10 });
    expect(cam.x).toBe(MAP_SIZE.w - 800);
    expect(cam.y).toBe(MAP_SIZE.h - 600);
  });

  it('returns x=0 when player is at exact left boundary', () => {
    const cam = computeCamera({ x: 0, y: 300 });
    expect(cam.x).toBe(0);
  });

  it('returns y=0 when player is at exact top boundary', () => {
    const cam = computeCamera({ x: 400, y: 0 });
    expect(cam.y).toBe(0);
  });

  it('returns clamped max x when player is past right boundary', () => {
    const cam = computeCamera({ x: MAP_SIZE.w + 100, y: 900 });
    expect(cam.x).toBe(MAP_SIZE.w - 800);
  });
});

// ---------------------------------------------------------------------------
// TC-12: interpolatePlayers — smooth position between server ticks
// ---------------------------------------------------------------------------

describe('TC-12: interpolatePlayers', () => {
  let performanceSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    setActivePinia(createPinia());
    _resetInterpolationState();

    performanceSpy = vi.fn(() => 0);
    vi.stubGlobal('performance', { now: performanceSpy });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns server position when no prev state recorded', () => {
    const gameStore = useGameStore();
    gameStore.players = [
      { id: 'p1', name: 'Alice', class: 'assault', x: 100, y: 200, angle: 0, hp: 100, maxHp: 100 },
    ];

    // No notifyTick called → prevPositions is empty → fallback to server position.
    const result = interpolatePlayers(0);
    expect(result).toHaveLength(1);
    expect(result[0].x).toBeCloseTo(100);
    expect(result[0].y).toBeCloseTo(200);
  });

  it('returns prevPos at alpha=0 (immediately after tick notification)', () => {
    const gameStore = useGameStore();
    gameStore.players = [
      { id: 'p1', name: 'Alice', class: 'assault', x: 100, y: 200, angle: 0, hp: 100, maxHp: 100 },
    ];

    // Record prev at t=0.
    performanceSpy.mockReturnValue(0);
    notifyTick();

    // Advance server position.
    gameStore.players[0].x = 200;
    gameStore.players[0].y = 400;

    // Call at t=0 → alpha=(0-0)/50=0 → prev position.
    const result = interpolatePlayers(0);
    expect(result[0].x).toBeCloseTo(100);
    expect(result[0].y).toBeCloseTo(200);
  });

  it('returns target position at alpha=1 (after full tick interval)', () => {
    const gameStore = useGameStore();
    gameStore.players = [
      { id: 'p1', name: 'Alice', class: 'assault', x: 100, y: 200, angle: 0, hp: 100, maxHp: 100 },
    ];

    performanceSpy.mockReturnValue(0);
    notifyTick();

    gameStore.players[0].x = 200;
    gameStore.players[0].y = 400;

    // At t=50ms alpha should be 50/50=1.
    const result = interpolatePlayers(50);
    expect(result[0].x).toBeCloseTo(200);
    expect(result[0].y).toBeCloseTo(400);
  });

  it('interpolates to midpoint at alpha=0.5', () => {
    const gameStore = useGameStore();
    gameStore.players = [
      { id: 'p1', name: 'Alice', class: 'assault', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
    ];

    performanceSpy.mockReturnValue(0);
    notifyTick();

    gameStore.players[0].x = 100;
    gameStore.players[0].y = 200;

    // At t=25ms alpha=0.5.
    const result = interpolatePlayers(25);
    expect(result[0].x).toBeCloseTo(50);
    expect(result[0].y).toBeCloseTo(100);
  });

  it('clamps alpha to 1 when time exceeds TICK_MS', () => {
    const gameStore = useGameStore();
    gameStore.players = [
      { id: 'p1', name: 'Alice', class: 'assault', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
    ];

    performanceSpy.mockReturnValue(0);
    notifyTick();

    gameStore.players[0].x = 100;
    gameStore.players[0].y = 100;

    // alpha = 200/50 = 4 → clamped to 1 → returns target position.
    const result = interpolatePlayers(200);
    expect(result[0].x).toBeCloseTo(100);
    expect(result[0].y).toBeCloseTo(100);
  });

  it('handles multiple players independently', () => {
    const gameStore = useGameStore();
    gameStore.players = [
      { id: 'p1', name: 'A', class: 'assault', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
      { id: 'p2', name: 'B', class: 'sniper', x: 0, y: 0, angle: 0, hp: 80, maxHp: 100 },
    ];

    performanceSpy.mockReturnValue(0);
    notifyTick();

    gameStore.players[0].x = 100;
    gameStore.players[1].x = 200;

    const result = interpolatePlayers(25); // alpha=0.5
    const p1 = result.find((p) => p.id === 'p1')!;
    const p2 = result.find((p) => p.id === 'p2')!;

    expect(p1.x).toBeCloseTo(50);
    expect(p2.x).toBeCloseTo(100);
  });

  it('interpolates angle along shortest arc when crossing ±π', () => {
    const gameStore = useGameStore();
    // prevAngle = 2.8 (close to π), targetAngle = -2.8 (close to -π)
    // raw delta = -2.8 - 2.8 = -5.6 (> -π) → add 2π → 0.683
    // at alpha=0.5 → 2.8 + 0.5*0.683 ≈ 3.14
    gameStore.players = [
      { id: 'p1', name: 'A', class: 'assault', x: 0, y: 0, angle: 2.8, hp: 100, maxHp: 100 },
    ];

    performanceSpy.mockReturnValue(0);
    notifyTick();

    gameStore.players[0].angle = -2.8;

    const result = interpolatePlayers(25); // alpha=0.5
    // Result should be near π (shortest path from 2.8 to -2.8 via π).
    expect(Math.abs(result[0].angle)).toBeCloseTo(Math.PI, 1);
  });
});
