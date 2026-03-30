<template>
  <!-- 3-layer rendering stack: Canvas behind (z:0) + SVG (z:1) + Canvas front (z:2) + FogOfWar (z:3) -->
  <div
    class="game-canvas-wrapper"
    style="position: relative"
    :style="{
      width: canvasWidth + 'px',
      height: canvasHeight + 'px',
      transform: shakeTransform,
    }"
  >
    <!-- Layer 0: Canvas behind — bullet trails -->
    <canvas
      id="behind"
      ref="canvasBehindRef"
      :width="canvasWidth"
      :height="canvasHeight"
      style="position: absolute; top: 0; left: 0; z-index: 0"
    />
    <!-- Layer 1: SVG — players, walls, projectiles, HP bars -->
    <svg
      id="objects"
      :width="canvasWidth"
      :height="canvasHeight"
      :viewBox="`0 0 ${canvasWidth} ${canvasHeight}`"
      style="position: absolute; top: 0; left: 0; z-index: 1"
    />
    <!-- Layer 2: Canvas front — particles, effects, leaderboard -->
    <canvas
      id="front"
      ref="canvasFrontRef"
      :width="canvasWidth"
      :height="canvasHeight"
      style="position: absolute; top: 0; left: 0; z-index: 2"
    />
    <!-- Layer 3: FogOfWar SVG overlay — fog of war mask -->
    <FogOfWar
      :fog-polygon="fogPolygon"
      :camera-x="camera.x"
      :camera-y="camera.y"
      :width="canvasWidth"
      :height="canvasHeight"
    />
    <!-- HUD: ability indicator overlaid on top of all layers -->
    <HUD />

    <!-- Death overlay: shown when local player is killed (TC-14) -->
    <DeathOverlay />

    <!-- Canvas behaviour sub-components (no visible DOM output) -->
    <CanvasBehind
      :canvas="canvasBehindRef"
      :projectiles="gameStore.projectiles"
      :camera-x="camera.x"
      :camera-y="camera.y"
    />
    <CanvasFront
      ref="canvasFrontComponentRef"
      :canvas="canvasFrontRef"
      :leaderboard="gameStore.leaderboard"
      :local-player-id="gameStore.localPlayerId"
      :camera-x="camera.x"
      :camera-y="camera.y"
      @shake="triggerScreenShake"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import HUD from './HUD.vue';
import FogOfWar from './FogOfWar.vue';
import CanvasBehind from './CanvasBehind.vue';
import CanvasFront from './CanvasFront.vue';
import DeathOverlay from '../ui/DeathOverlay.vue';
import { useRenderer } from '../../composables/useRenderer';
import { useGameStore } from '../../stores/gameStore';
import { useSocket } from '../../composables/useSocket';
import type { PlayerHitPayload } from '@shared/game';

/** Default viewport width in pixels. */
const BASE_W = 800;
/** Default viewport height in pixels. */
const BASE_H = 600;

/** Reactive canvas/SVG dimensions — updated when entering/leaving fullscreen. */
const canvasWidth = ref(BASE_W);
const canvasHeight = ref(BASE_H);

/** Template ref for canvas#behind. */
const canvasBehindRef = ref<HTMLCanvasElement | null>(null);
/** Template ref for canvas#front. */
const canvasFrontRef = ref<HTMLCanvasElement | null>(null);
/** Template ref to CanvasFront component (for calling onPlayerHit). */
const canvasFrontComponentRef = ref<InstanceType<typeof CanvasFront> | null>(null);

const gameStore = useGameStore();
const { getSocket } = useSocket();

/**
 * Renderer state: camera position and fog-of-war polygon.
 * useRenderer manages the rAF loop and updates fog each tick.
 */
const { camera, fogPolygon, start: startRenderer, stop: stopRenderer } = useRenderer();

// ---------------------------------------------------------------------------
// Screen shake (TC-13)
// ---------------------------------------------------------------------------

/** Remaining screen shake duration in ms. > 0 = actively shaking. */
const shakeRemaining = ref(0);

/** Total screen shake duration in ms. */
const SHAKE_DURATION_MS = 300;

/** rAF handle for the shake countdown loop. */
let shakeRafId = 0;
let shakeLastTime = 0;

/**
 * CSS transform applied to the wrapper while screen shake is active.
 * Randomly shifts ±5px to simulate camera jitter. Returns 'none' when idle.
 */
const shakeTransform = computed<string>(() => {
  if (shakeRemaining.value <= 0) return 'none';
  const dx = (Math.random() * 10 - 5).toFixed(1);
  const dy = (Math.random() * 10 - 5).toFixed(1);
  return `translate(${dx}px, ${dy}px)`;
});

/** Decrement shakeRemaining each frame; stops loop when it reaches 0. */
function shakeLoop(now: number): void {
  const dt = shakeLastTime === 0 ? 0 : now - shakeLastTime;
  shakeLastTime = now;
  if (dt > 0) {
    shakeRemaining.value = Math.max(0, shakeRemaining.value - dt);
  }
  if (shakeRemaining.value > 0) {
    shakeRafId = requestAnimationFrame(shakeLoop);
  } else {
    shakeRafId = 0;
    shakeLastTime = 0;
  }
}

/**
 * Start a 300ms screen shake.
 * Triggered by CanvasFront when the local player is hit.
 */
function triggerScreenShake(): void {
  shakeRemaining.value = SHAKE_DURATION_MS;
  if (shakeRafId === 0) {
    shakeLastTime = 0;
    shakeRafId = requestAnimationFrame(shakeLoop);
  }
}

/** Expose for unit tests. */
defineExpose({ shakeRemaining, triggerScreenShake });

// ---------------------------------------------------------------------------
// playerHit forwarding
// ---------------------------------------------------------------------------

/**
 * Forward Socket.IO `playerHit` to CanvasFront.
 * Resolves victim and attacker world positions from gameStore.
 */
function handlePlayerHit(payload: PlayerHitPayload): void {
  const front = canvasFrontComponentRef.value;
  if (!front) return;

  const victim = gameStore.players.find((p) => p.id === payload.victimId);
  const attacker = gameStore.players.find((p) => p.id === payload.attackerId);

  front.onPlayerHit(
    payload,
    victim?.x ?? 0,
    victim?.y ?? 0,
    attacker?.x,
    attacker?.y,
    attacker?.class === 'tank',
  );
}

// ---------------------------------------------------------------------------
// Fullscreen
// ---------------------------------------------------------------------------

/**
 * Recalculate canvas dimensions on fullscreen change.
 *
 * When in fullscreen the layers expand to fill the screen.
 * When leaving fullscreen the layers revert to BASE_W × BASE_H.
 */
function onFullscreenChange(): void {
  if (document.fullscreenElement) {
    canvasWidth.value = window.innerWidth;
    canvasHeight.value = window.innerHeight;
  } else {
    canvasWidth.value = BASE_W;
    canvasHeight.value = BASE_H;
  }
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange);
  startRenderer();

  const sock = getSocket();
  if (sock) {
    sock.on('playerHit', handlePlayerHit);
  }
});

onUnmounted(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  stopRenderer();

  const sock = getSocket();
  if (sock) {
    sock.off('playerHit', handlePlayerHit);
  }

  if (shakeRafId !== 0) {
    cancelAnimationFrame(shakeRafId);
    shakeRafId = 0;
  }
});
</script>
