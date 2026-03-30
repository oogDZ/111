/**
 * useParticles — manages particle effects for hit and death events.
 *
 * Particles are spawned at a world position and updated each frame.
 * Each particle has a position, velocity, remaining lifetime and alpha.
 *
 * Usage:
 * ```ts
 * const { particles, spawnHitParticles, spawnDeathParticles, update } = useParticles();
 * // In rAF loop:
 * update(dt);
 * ```
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A single particle in world space. */
export interface Particle {
  /** World X position. */
  x: number;
  /** World Y position. */
  y: number;
  /** Horizontal velocity in px/ms. */
  vx: number;
  /** Vertical velocity in px/ms. */
  vy: number;
  /** Remaining lifetime in milliseconds (reaches 0 when dead). */
  life: number;
  /** Initial lifetime used to derive alpha. */
  maxLife: number;
  /** Particle size in pixels. */
  size: number;
  /** CSS color string. */
  color: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Number of particles spawned on a normal hit. */
const HIT_PARTICLE_COUNT = 10;

/** Particle lifetime in milliseconds. */
const PARTICLE_LIFE_MS = 400;

/** Max initial speed in px/ms. */
const MAX_SPEED = 0.18;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Return a random float in [min, max). */
function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

// ---------------------------------------------------------------------------
// Composable
// ---------------------------------------------------------------------------

/**
 * Create and manage a particle pool for hit/death effects.
 *
 * @returns Reactive particle array and spawner/updater functions.
 */
export function useParticles() {
  /** Live particles array. Modify via spawn* helpers, not directly. */
  const particles: Particle[] = [];

  /**
   * Spawn hit particles at world position (x, y).
   * 8–12 small shrapnel particles in random directions.
   *
   * @param x - World X of the hit point.
   * @param y - World Y of the hit point.
   * @param count - Number of particles to spawn (default HIT_PARTICLE_COUNT).
   */
  function spawnHitParticles(x: number, y: number, count = HIT_PARTICLE_COUNT): void {
    for (let i = 0; i < count; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(0.04, MAX_SPEED);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: PARTICLE_LIFE_MS,
        maxLife: PARTICLE_LIFE_MS,
        size: rand(2, 4),
        color: '#ff6633',
      });
    }
  }

  /**
   * Spawn death / shrapnel particles at world position (x, y).
   * More particles, higher speed — used for the death explosion.
   *
   * @param x - World X of the death position.
   * @param y - World Y of the death position.
   */
  function spawnDeathParticles(x: number, y: number): void {
    const count = 20;
    for (let i = 0; i < count; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(0.08, 0.3);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: rand(300, 700),
        maxLife: 700,
        size: rand(3, 7),
        color: i % 3 === 0 ? '#ff4400' : '#ffaa00',
      });
    }
  }

  /**
   * Advance all particles by `dt` milliseconds.
   * Removes dead particles (life <= 0).
   *
   * @param dt - Elapsed milliseconds since last frame.
   */
  function update(dt: number): void {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }
  }

  return {
    /** Live particles — read-only for rendering. */
    particles,
    /** Spawn shrapnel burst for a hit event. */
    spawnHitParticles,
    /** Spawn larger death explosion. */
    spawnDeathParticles,
    /** Advance all particles by dt ms. */
    update,
  };
}
