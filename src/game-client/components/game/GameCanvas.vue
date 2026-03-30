<template>
  <!-- 3-layer rendering stack: Canvas behind (z:0) + SVG (z:1) + Canvas front (z:2) + FogOfWar (z:3) -->
  <div
    class="game-canvas-wrapper"
    style="position: relative"
    :style="{ width: canvasWidth + 'px', height: canvasHeight + 'px' }"
  >
    <!-- Layer 0: Canvas behind — bullet trails -->
    <canvas
      id="behind"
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
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import HUD from './HUD.vue';
import FogOfWar from './FogOfWar.vue';
import { useRenderer } from '../../composables/useRenderer';

/** Default viewport width in pixels. */
const BASE_W = 800;
/** Default viewport height in pixels. */
const BASE_H = 600;

/** Reactive canvas/SVG dimensions — updated when entering/leaving fullscreen. */
const canvasWidth = ref(BASE_W);
const canvasHeight = ref(BASE_H);

/**
 * Renderer state: camera position and fog-of-war polygon.
 * useRenderer manages the rAF loop and updates fog each tick.
 */
const { camera, fogPolygon, start: startRenderer, stop: stopRenderer } = useRenderer();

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

onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange);
  startRenderer();
});

onUnmounted(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  stopRenderer();
});
</script>
