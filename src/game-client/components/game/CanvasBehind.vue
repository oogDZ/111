<template>
  <!-- CanvasBehind renders into the canvas#behind element owned by GameCanvas.vue.
       This component does not output its own DOM element; it drives the existing
       canvas via the injected canvas reference (prop). -->
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue';
import type { Projectile } from '@shared/game';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

/** Props passed down from GameCanvas.vue. */
const props = defineProps<{
  /** The canvas element managed by layer 0 (canvas#behind). */
  canvas: HTMLCanvasElement | null;
  /** Current projectiles from gameStore. */
  projectiles: Projectile[];
  /** Camera X offset (world-space top-left of viewport). */
  cameraX: number;
  /** Camera Y offset (world-space top-left of viewport). */
  cameraY: number;
}>();

// ---------------------------------------------------------------------------
// Trail state
// ---------------------------------------------------------------------------

/** Maximum number of historical positions to keep per projectile. */
const MAX_TRAIL_LENGTH = 8;

/** Trail history: maps projectile id → ring of past world positions. */
const trailHistory = new Map<string, Array<{ x: number; y: number }>>();

/** Canvas 2D context; obtained on mount. */
let ctx: CanvasRenderingContext2D | null = null;

/** rAF handle. */
let rafId = 0;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Update trail history from the current projectiles list.
 * Removes entries for projectiles that no longer exist.
 */
function updateTrails(): void {
  const liveIds = new Set(props.projectiles.map((p) => p.id));

  // Prune dead projectiles.
  for (const id of trailHistory.keys()) {
    if (!liveIds.has(id)) {
      trailHistory.delete(id);
    }
  }

  // Append current position to each live projectile's trail.
  for (const proj of props.projectiles) {
    let trail = trailHistory.get(proj.id);
    if (!trail) {
      trail = [];
      trailHistory.set(proj.id, trail);
    }
    trail.push({ x: proj.x, y: proj.y });
    if (trail.length > MAX_TRAIL_LENGTH) {
      trail.shift();
    }
  }
}

/**
 * Draw one frame:
 * 1. Fade existing content (globalAlpha 0.85 rect = leaves 15% visible from prior frame).
 * 2. Render all active projectile trails as lines with decreasing alpha.
 */
function drawFrame(): void {
  if (!ctx || !props.canvas) return;

  const { width, height } = props.canvas;

  // Fade-out prior frame (0.85 coverage of black = trailing ghost effect).
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 1;

  // Draw trails.
  for (const [, trail] of trailHistory) {
    if (trail.length < 2) continue;

    for (let i = 1; i < trail.length; i++) {
      const alpha = i / trail.length; // older points = lower alpha
      ctx.globalAlpha = alpha * 0.8;
      ctx.strokeStyle = '#ffdd88';
      ctx.lineWidth = 2;
      ctx.beginPath();

      const prev = trail[i - 1];
      const curr = trail[i];

      ctx.moveTo(prev.x - props.cameraX, prev.y - props.cameraY);
      ctx.lineTo(curr.x - props.cameraX, curr.y - props.cameraY);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// rAF loop
// ---------------------------------------------------------------------------

function loop(): void {
  updateTrails();
  drawFrame();
  rafId = requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

onMounted(() => {
  if (props.canvas) {
    ctx = props.canvas.getContext('2d');
  }
  rafId = requestAnimationFrame(loop);
});

onUnmounted(() => {
  if (rafId !== 0) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
});

// Re-acquire context if canvas reference changes (e.g. fullscreen rebuild).
watch(
  () => props.canvas,
  (canvas) => {
    ctx = canvas ? canvas.getContext('2d') : null;
  },
);
</script>
