<template>
  <!-- CanvasFront renders into the canvas#front element owned by GameCanvas.vue.
       No DOM output — drives the canvas via the injected canvas prop. -->
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue';
import type { LeaderboardEntry } from '@shared/game';
import type { PlayerHitPayload } from '@shared/game';
import { useParticles } from '../../composables/useParticles';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

const props = defineProps<{
  /** The canvas element managed by layer 2 (canvas#front). */
  canvas: HTMLCanvasElement | null;
  /** Leaderboard sorted by kills (passed from gameStore via parent). */
  leaderboard: LeaderboardEntry[];
  /** Socket.IO id of the local player — used to detect screen-shake. */
  localPlayerId: string | null;
  /** Camera X offset (world top-left). */
  cameraX: number;
  /** Camera Y offset (world top-left). */
  cameraY: number;
}>();

// ---------------------------------------------------------------------------
// Emits — screen shake signal to parent (GameCanvas.vue)
// ---------------------------------------------------------------------------

const emit = defineEmits<{
  /** Emitted when screen shake should start. */
  (e: 'shake'): void;
}>();

// ---------------------------------------------------------------------------
// Particle system
// ---------------------------------------------------------------------------

const { particles, spawnHitParticles, update: updateParticles } = useParticles();

// ---------------------------------------------------------------------------
// Laser beam state
// ---------------------------------------------------------------------------

interface LaserBeam {
  /** Attacker world position. */
  fromX: number;
  fromY: number;
  /** Victim world position. */
  toX: number;
  toY: number;
  /** Remaining display time in ms. */
  life: number;
}

/** Active laser beams (Tank ability hits). */
const laserBeams: LaserBeam[] = [];

/** Duration a laser beam is visible in ms. */
const LASER_LIFE_MS = 200;

// ---------------------------------------------------------------------------
// Public API — triggered by parent from Socket.IO events
// ---------------------------------------------------------------------------

/**
 * Handle a `playerHit` event.
 * - Always spawn hit particles at the victim's position.
 * - If `isLaser` flag is set: also register a laser beam.
 * - Emit `shake` if the local player was hit.
 *
 * @param payload - The playerHit Socket.IO payload.
 * @param victimX - Victim's world X (looked up by parent from gameStore).
 * @param victimY - Victim's world Y.
 * @param attackerX - Attacker's world X (for laser beam origin).
 * @param attackerY - Attacker's world Y.
 * @param isLaser - True when the hit was a tank laser (type === "laser").
 */
function onPlayerHit(
  payload: PlayerHitPayload,
  victimX: number,
  victimY: number,
  attackerX?: number,
  attackerY?: number,
  isLaser = false,
): void {
  // Spawn shrapnel particles at the hit position.
  spawnHitParticles(victimX, victimY);

  // Laser beam from Tank to victim.
  if (isLaser && attackerX !== undefined && attackerY !== undefined) {
    laserBeams.push({
      fromX: attackerX,
      fromY: attackerY,
      toX: victimX,
      toY: victimY,
      life: LASER_LIFE_MS,
    });
  }

  // Trigger screen shake for local player.
  if (payload.victimId === props.localPlayerId) {
    emit('shake');
  }
}

/** Expose onPlayerHit so GameCanvas.vue can call it directly. */
defineExpose({ onPlayerHit });

// ---------------------------------------------------------------------------
// Canvas & rendering
// ---------------------------------------------------------------------------

let ctx: CanvasRenderingContext2D | null = null;
let rafId = 0;
let lastFrameTime = 0;

/**
 * Draw leaderboard table in the top-right corner of the canvas.
 */
function drawLeaderboard(): void {
  if (!ctx || !props.canvas) return;

  const { width } = props.canvas;
  const entries = props.leaderboard.slice(0, 10); // max 10 entries
  const lineH = 18;
  const paddingRight = 10;
  const paddingTop = 10;
  const rowW = 160;

  ctx.save();
  ctx.font = '13px monospace';
  ctx.textAlign = 'right';

  entries.forEach((entry, i) => {
    const y = paddingTop + i * lineH;
    const x = width - paddingRight;

    // Row background.
    ctx!.globalAlpha = 0.5;
    ctx!.fillStyle = '#111';
    ctx!.fillRect(x - rowW, y - 13, rowW, lineH);
    ctx!.globalAlpha = 1;

    // Text.
    ctx!.fillStyle = '#e0e0e0';
    ctx!.fillText(`${i + 1}. ${entry.name}  ${entry.kills}k`, x, y);
  });

  ctx.restore();
}

/**
 * Draw active laser beams.
 */
function drawLasers(): void {
  if (!ctx) return;

  for (const beam of laserBeams) {
    const alpha = beam.life / LASER_LIFE_MS;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ffff00';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#ffff00';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(beam.fromX - props.cameraX, beam.fromY - props.cameraY);
    ctx.lineTo(beam.toX - props.cameraX, beam.toY - props.cameraY);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draw all active particles.
 */
function drawParticles(): void {
  if (!ctx) return;

  for (const p of particles) {
    const alpha = p.life / p.maxLife;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.fillRect(
      p.x - props.cameraX - p.size / 2,
      p.y - props.cameraY - p.size / 2,
      p.size,
      p.size,
    );
  }
  ctx.globalAlpha = 1;
}

/**
 * One frame: clear canvas, update state, draw all layers.
 */
function loop(now: number): void {
  const dt = lastFrameTime === 0 ? 0 : now - lastFrameTime;
  lastFrameTime = now;

  if (ctx && props.canvas) {
    ctx.clearRect(0, 0, props.canvas.width, props.canvas.height);

    // Update particles and laser beams.
    if (dt > 0) {
      updateParticles(dt);

      for (let i = laserBeams.length - 1; i >= 0; i--) {
        laserBeams[i].life -= dt;
        if (laserBeams[i].life <= 0) {
          laserBeams.splice(i, 1);
        }
      }
    }

    // Draw layers: particles → lasers → leaderboard.
    drawParticles();
    drawLasers();
    drawLeaderboard();
  }

  rafId = requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

onMounted(() => {
  if (props.canvas) {
    ctx = props.canvas.getContext('2d');
  }
  lastFrameTime = 0;
  rafId = requestAnimationFrame(loop);
});

onUnmounted(() => {
  if (rafId !== 0) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
});

watch(
  () => props.canvas,
  (canvas) => {
    ctx = canvas ? canvas.getContext('2d') : null;
    lastFrameTime = 0;
  },
);
</script>
