<template>
  <div class="hud" data-testid="hud">
    <!-- Q-ability indicator -->
    <div
      class="ability-indicator"
      :class="{
        'ability-charging': gameStore.abilityCharging,
        'ability-cooldown': gameStore.abilityCooldownActive,
        'ability-ready': !gameStore.abilityCooldownActive && !gameStore.abilityCharging,
      }"
      data-testid="ability-indicator"
    >
      <span class="ability-key" :class="{ 'ability-key-disabled': gameStore.abilityCooldownActive }">
        Q
      </span>
      <span class="ability-label">{{ abilityLabel }}</span>
      <span v-if="gameStore.abilityCharging" class="ability-status" data-testid="ability-charging-label">
        Заряд...
      </span>
      <span v-else-if="gameStore.abilityCooldownActive" class="ability-status" data-testid="ability-cooldown-label">
        {{ cooldownSeconds }}с
      </span>
      <span v-else class="ability-status" data-testid="ability-ready-label">Готово</span>

      <!-- Cooldown progress bar (shrinks left-to-right as cooldown depletes) -->
      <div v-if="gameStore.abilityCooldownActive" class="cooldown-bar-wrapper" data-testid="cooldown-bar">
        <div
          class="cooldown-bar-fill"
          :style="{ width: cooldownProgressPct + '%' }"
        />
      </div>

      <!-- Tank charge progress bar (fills over 1 second) -->
      <div v-if="gameStore.abilityCharging" class="charge-bar-wrapper" data-testid="charge-bar">
        <div
          class="charge-bar-fill"
          :style="{ width: chargeProgressPct + '%' }"
        />
      </div>
    </div>

    <!-- Fullscreen toggle button (TC-18) -->
    <button
      class="fullscreen-btn"
      data-testid="fullscreen-btn"
      :title="isFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим'"
      @click="toggleFullscreen"
    >
      <span v-if="isFullscreen">&#x26F6;</span>
      <span v-else>&#x26F6;</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useGameStore } from '../../stores/gameStore';
import { useFullscreen } from '../../composables/useFullscreen';

const gameStore = useGameStore();
const { isFullscreen, toggleFullscreen } = useFullscreen();

/** Derive ability name from the local player's class. */
const abilityLabel = computed<string>(() => {
  const local = gameStore.players.find((p) => p.id === gameStore.localPlayerId);
  if (!local) return 'Способность';
  switch (local.class) {
    case 'sniper':
      return 'Выстрел в упор';
    case 'tank':
      return 'Щит';
    case 'assault':
      return 'Рывок';
    default:
      return 'Способность';
  }
});

/** Max cooldown for the current player class, derived from store / player class. */
const maxCooldownMs = computed<number>(() => {
  const local = gameStore.players.find((p) => p.id === gameStore.localPlayerId);
  if (!local) return 5000;
  const classMap: Record<string, number> = { sniper: 5000, tank: 5000, assault: 3000 };
  return classMap[local.class] ?? 5000;
});

/** Remaining cooldown formatted as seconds (ceiling), shown in the status label. */
const cooldownSeconds = computed<string>(() => {
  return Math.ceil(gameStore.cooldownRemaining / 1000).toString();
});

/**
 * Cooldown progress as a percentage (100% = full cooldown, 0% = ready).
 * The bar shrinks from 100% to 0% as cooldown depletes.
 */
const cooldownProgressPct = computed<number>(() => {
  if (maxCooldownMs.value === 0) return 0;
  return Math.min(100, (gameStore.cooldownRemaining / maxCooldownMs.value) * 100);
});

// ---------------------------------------------------------------------------
// Tank charge animation (fills 0→100% over TANK_CHARGE_MS = 1000ms)
// ---------------------------------------------------------------------------

/** How many milliseconds the Tank charge animation has been running. */
const chargeElapsedMs = ref(0);

/** Tank charge animation progress (0–100%). */
const chargeProgressPct = computed<number>(() => {
  if (!gameStore.abilityCharging) return 0;
  return Math.min(100, (chargeElapsedMs.value / 1000) * 100);
});

// ---------------------------------------------------------------------------
// rAF loop for cooldown decrement and charge animation
// ---------------------------------------------------------------------------

let rafId = 0;
let lastFrameTime = 0;

function onFrame(now: number): void {
  const dt = lastFrameTime === 0 ? 0 : now - lastFrameTime;
  lastFrameTime = now;

  // Decrement cooldown counter each frame.
  if (dt > 0) {
    gameStore.decrementCooldown(dt);
  }

  // Advance Tank charge animation.
  if (gameStore.abilityCharging) {
    chargeElapsedMs.value = Math.min(1000, chargeElapsedMs.value + dt);
  } else {
    chargeElapsedMs.value = 0;
  }

  rafId = requestAnimationFrame(onFrame);
}

onMounted(() => {
  lastFrameTime = 0;
  rafId = requestAnimationFrame(onFrame);
});

onUnmounted(() => {
  if (rafId !== 0) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
});
</script>

<style scoped>
.hud {
  position: absolute;
  bottom: 1rem;
  left: 1rem;
  pointer-events: none;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  align-items: flex-start;
}

.ability-indicator {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  background: rgba(0, 0, 0, 0.6);
  border: 2px solid #555;
  border-radius: 0.5rem;
  padding: 0.4rem 0.8rem;
  color: #eaeaea;
  font-family: sans-serif;
  font-size: 0.85rem;
  min-width: 160px;
  transition: border-color 0.2s;
}

.ability-indicator > .ability-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.ability-indicator.ability-ready {
  border-color: #4caf50;
}

.ability-indicator.ability-charging {
  border-color: #ff9800;
}

.ability-indicator.ability-cooldown {
  border-color: #555;
  opacity: 0.7;
}

.ability-key {
  background: #333;
  border: 1px solid #888;
  border-radius: 0.3rem;
  padding: 0.1rem 0.4rem;
  font-weight: bold;
  font-size: 0.9rem;
  min-width: 1.5rem;
  text-align: center;
  display: inline-block;
}

.ability-key-disabled {
  opacity: 0.5;
}

.ability-label {
  flex: 1;
  font-weight: 500;
}

.ability-status {
  font-size: 0.75rem;
  color: #a0a0b0;
}

/* Cooldown bar */
.cooldown-bar-wrapper,
.charge-bar-wrapper {
  width: 100%;
  height: 4px;
  background: rgba(255, 255, 255, 0.15);
  border-radius: 2px;
  overflow: hidden;
}

.cooldown-bar-fill {
  height: 100%;
  background: #888;
  border-radius: 2px;
  transition: width 0.05s linear;
}

.charge-bar-fill {
  height: 100%;
  background: #ff9800;
  border-radius: 2px;
  transition: width 0.05s linear;
}

/* Fullscreen button */
.fullscreen-btn {
  pointer-events: all;
  background: rgba(0, 0, 0, 0.6);
  border: 2px solid #555;
  border-radius: 0.4rem;
  color: #eaeaea;
  cursor: pointer;
  font-size: 1.1rem;
  padding: 0.3rem 0.6rem;
  transition: border-color 0.2s, background 0.2s;
}

.fullscreen-btn:hover {
  border-color: #aaa;
  background: rgba(0, 0, 0, 0.8);
}

.fullscreen-btn:active {
  background: rgba(80, 80, 80, 0.8);
}
</style>
