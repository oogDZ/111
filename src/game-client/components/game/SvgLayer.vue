<template>
  <!--
    SvgLayer — middle rendering layer (z:1).
    Renders walls, players with HP bars, and projectiles using SVG.
    The camera transform is applied via a single <g> so all objects move together.
  -->
  <svg
    :width="width"
    :height="height"
    :viewBox="`0 0 ${width} ${height}`"
    style="position: absolute; top: 0; left: 0; overflow: visible"
  >
    <!-- Camera transform: translate all objects by -camera offset -->
    <g :transform="cameraTransform">
      <!-- Walls -->
      <rect
        v-for="(wall, idx) in walls"
        :key="'wall-' + idx"
        :x="wall.x"
        :y="wall.y"
        :width="wall.width"
        :height="wall.height"
        fill="#555"
        stroke="#333"
        stroke-width="1"
      />

      <!-- Projectiles -->
      <circle
        v-for="proj in projectiles"
        :key="'proj-' + proj.id"
        :cx="proj.x"
        :cy="proj.y"
        r="4"
        fill="#ff0"
        :data-id="proj.id"
      />

      <!-- Players: body circle + HP bar -->
      <g
        v-for="player in interpolatedPlayers"
        :key="'player-' + player.id"
      >
        <!-- Player body -->
        <circle
          :cx="player.x"
          :cy="player.y"
          r="16"
          fill="#4af"
          stroke="#fff"
          stroke-width="2"
          :data-id="player.id"
        />

        <!-- HP bar background -->
        <rect
          :x="player.x - 15"
          :y="player.y - 26"
          :width="30"
          height="4"
          fill="#333"
          rx="1"
        />

        <!-- HP bar fill — width = (hp/maxHp) * 30 -->
        <rect
          :x="player.x - 15"
          :y="player.y - 26"
          :width="hpBarWidth(player.id)"
          height="4"
          fill="#0f0"
          rx="1"
          :data-hp-bar="player.id"
        />
      </g>
    </g>
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useGameStore } from '../../stores/gameStore';
import type { InterpolatedPlayer } from '../../composables/useRenderer';
import type { Projectile, Wall } from '@shared/game';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface Props {
  /** Camera transform string, e.g. "translate(-400,-300)". */
  cameraTransform: string;
  /** Interpolated player positions from useRenderer. */
  interpolatedPlayers: InterpolatedPlayer[];
  /** Viewport width in pixels. */
  width?: number;
  /** Viewport height in pixels. */
  height?: number;
}

const props = withDefaults(defineProps<Props>(), {
  width: 800,
  height: 600,
});

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

const gameStore = useGameStore();

/**
 * Walls from the game store (set once on initial gameState).
 */
const walls = computed<Wall[]>(() => gameStore.walls);

/**
 * Active projectiles from the game store (updated each gameStateDelta).
 */
const projectiles = computed<Projectile[]>(() => gameStore.projectiles);

// ---------------------------------------------------------------------------
// HP bar helpers
// ---------------------------------------------------------------------------

/**
 * Compute HP bar fill width for a given player.
 * Width = (hp / maxHp) * 30, clamped to [0, 30].
 *
 * @param playerId - The player's ID.
 * @returns Bar width in pixels (0–30).
 */
function hpBarWidth(playerId: string): number {
  const player = gameStore.players.find((p) => p.id === playerId);
  if (!player || player.maxHp <= 0) return 0;
  return Math.max(0, Math.min(30, (player.hp / player.maxHp) * 30));
}
</script>
