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
      <span class="ability-key">Q</span>
      <span class="ability-label">{{ abilityLabel }}</span>
      <span v-if="gameStore.abilityCharging" class="ability-status">Заряд...</span>
      <span v-else-if="gameStore.abilityCooldownActive" class="ability-status">Кулдаун</span>
      <span v-else class="ability-status">Готово</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useGameStore } from '../../stores/gameStore';

const gameStore = useGameStore();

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
</script>

<style scoped>
.hud {
  position: absolute;
  bottom: 1rem;
  left: 1rem;
  pointer-events: none;
  z-index: 10;
}

.ability-indicator {
  display: flex;
  align-items: center;
  gap: 0.5rem;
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
}

.ability-label {
  flex: 1;
  font-weight: 500;
}

.ability-status {
  font-size: 0.75rem;
  color: #a0a0b0;
}
</style>
