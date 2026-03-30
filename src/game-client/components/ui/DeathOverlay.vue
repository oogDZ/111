<template>
  <div
    v-if="visible"
    class="death-overlay"
    data-testid="death-overlay"
  >
    <div class="death-panel">
      <h2 class="death-title">Вы убиты!</h2>

      <p class="death-timer" data-testid="death-timer">
        {{ timerDisplay }}
      </p>

      <div class="class-options">
        <button
          v-for="option in classOptions"
          :key="option.value"
          class="class-btn"
          :data-testid="`respawn-btn-${option.value}`"
          :disabled="!canRespawn || respawning"
          @click="selectClass(option.value)"
        >
          <span class="class-icon">{{ option.icon }}</span>
          <span class="class-name">{{ option.label }}</span>
        </button>
      </div>

      <p v-if="canRespawn" class="respawn-hint">Выберите класс для возрождения</p>
      <p v-else class="respawn-hint">Возрождение доступно через {{ secondsLeft }} сек.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useSocket } from '../../composables/useSocket';
import { useGameStore } from '../../stores/gameStore';
import type { PlayerDiedPayload, PlayerSpawnedPayload, PlayerRespawnPayload } from '@shared/game';

/** Respawn cooldown in milliseconds (TC-14: 30 seconds). */
const RESPAWN_DELAY_MS = 30_000;

const { getSocket } = useSocket();
const gameStore = useGameStore();

/** Whether the death overlay is currently shown. */
const visible = ref(false);
/** Whether the respawn button is enabled (cooldown expired). */
const canRespawn = ref(false);
/** Whether a respawn request is in flight. */
const respawning = ref(false);
/** Remaining seconds displayed to the player. */
const secondsLeft = ref(30);

/** Interval handle for the per-second countdown display. */
let countdownInterval: ReturnType<typeof setInterval> | null = null;
/** Timeout handle for enabling the respawn button after RESPAWN_DELAY_MS. */
let respawnTimeout: ReturnType<typeof setTimeout> | null = null;

const classOptions: Array<{
  value: 'sniper' | 'tank' | 'assault';
  label: string;
  icon: string;
}> = [
  { value: 'sniper', label: 'Снайпер', icon: '🎯' },
  { value: 'tank', label: 'Танк', icon: '🛡️' },
  { value: 'assault', label: 'Штурмовик', icon: '⚡' },
];

/**
 * Human-readable timer string (e.g. "0:30" → "0:00").
 * Counts down from 30 to 0.
 */
const timerDisplay = computed<string>(() => {
  const s = Math.max(0, secondsLeft.value);
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${ss.toString().padStart(2, '0')}`;
});

/** Start the 30-second countdown. Enables the respawn button when it expires. */
function startCountdown(): void {
  secondsLeft.value = 30;
  canRespawn.value = false;

  // Per-second visual decrement.
  countdownInterval = setInterval(() => {
    secondsLeft.value = Math.max(0, secondsLeft.value - 1);
  }, 1_000);

  // Unlock the respawn button after the full delay.
  respawnTimeout = setTimeout(() => {
    canRespawn.value = true;
    if (countdownInterval !== null) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
    secondsLeft.value = 0;
  }, RESPAWN_DELAY_MS);
}

/** Clear pending timers (called on unmount and on respawn). */
function clearTimers(): void {
  if (countdownInterval !== null) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  if (respawnTimeout !== null) {
    clearTimeout(respawnTimeout);
    respawnTimeout = null;
  }
}

/** Show the overlay and start the countdown when local player dies. */
function onPlayerDied(payload: PlayerDiedPayload): void {
  if (payload.victimId !== gameStore.localPlayerId) return;
  visible.value = true;
  respawning.value = false;
  startCountdown();
}

/**
 * Hide the overlay when the local player respawns.
 * Triggered by `playerSpawned` event from the server.
 */
function onPlayerSpawned(payload: PlayerSpawnedPayload): void {
  if (payload.playerId !== gameStore.localPlayerId) return;
  visible.value = false;
  respawning.value = false;
  clearTimers();
}

/** Emit playerRespawn with the chosen class and hide the overlay. */
function selectClass(playerClass: 'sniper' | 'tank' | 'assault'): void {
  const socket = getSocket();
  if (!socket || !canRespawn.value || respawning.value) return;

  respawning.value = true;
  clearTimers();

  const payload: PlayerRespawnPayload = { class: playerClass };
  socket.emit('playerRespawn', payload);
}

onMounted(() => {
  const socket = getSocket();
  if (socket) {
    socket.on('playerDied', onPlayerDied);
    socket.on('playerSpawned', onPlayerSpawned);
  }
});

onUnmounted(() => {
  const socket = getSocket();
  if (socket) {
    socket.off('playerDied', onPlayerDied);
    socket.off('playerSpawned', onPlayerSpawned);
  }
  clearTimers();
});

/** Expose for unit tests (TC-14). */
defineExpose({ visible, canRespawn, secondsLeft, timerDisplay, onPlayerDied, onPlayerSpawned });
</script>

<style scoped>
.death-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.75);
  z-index: 100;
  font-family: sans-serif;
}

.death-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1.25rem;
  padding: 2.5rem 3rem;
  background: #1a1a2e;
  border: 2px solid #e94560;
  border-radius: 1rem;
  color: #eaeaea;
  min-width: 320px;
}

.death-title {
  font-size: 2rem;
  color: #e94560;
  margin: 0;
}

.death-timer {
  font-size: 2.5rem;
  font-variant-numeric: tabular-nums;
  margin: 0;
}

.class-options {
  display: flex;
  gap: 1rem;
}

.class-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 1rem 1.5rem;
  background: #16213e;
  border: 2px solid #0f3460;
  border-radius: 0.75rem;
  color: #eaeaea;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
  min-width: 100px;
}

.class-btn:hover:not(:disabled) {
  border-color: #e94560;
  background: #0f3460;
}

.class-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.class-icon {
  font-size: 2rem;
  margin-bottom: 0.25rem;
}

.class-name {
  font-size: 0.9rem;
  font-weight: bold;
}

.respawn-hint {
  font-size: 0.85rem;
  color: #a0a0b0;
  margin: 0;
}
</style>
