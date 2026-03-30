<template>
  <!-- 3-layer rendering stack: Canvas behind (z:0) + SVG (z:1) + Canvas front (z:2) -->
  <div class="game-canvas-wrapper" style="position: relative; width: 800px; height: 600px">
    <!-- Layer 0: Canvas behind — bullet trails -->
    <canvas
      id="behind"
      :width="800"
      :height="600"
      style="position: absolute; top: 0; left: 0; z-index: 0"
    />
    <!-- Layer 1: SVG — players, walls, projectiles, HP bars -->
    <svg
      id="objects"
      :width="800"
      :height="600"
      viewBox="0 0 800 600"
      style="position: absolute; top: 0; left: 0; z-index: 1"
    />
    <!-- Layer 2: Canvas front — particles, effects, leaderboard -->
    <canvas
      id="front"
      :width="800"
      :height="600"
      style="position: absolute; top: 0; left: 0; z-index: 2"
    />
    <!-- HUD: ability indicator overlaid on top of all layers -->
    <HUD />
  </div>
</template>

<script setup lang="ts">
import HUD from './HUD.vue';
// GameCanvas mounts 3 rendering layers per SVC-1 § 5 (Code Map, TC-71).
// Full rendering logic is implemented in TASK-37..TASK-40.
</script>
