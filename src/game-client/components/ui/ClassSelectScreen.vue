<template>
  <div class="class-select-screen" data-testid="class-select-screen">
    <h2>Выберите класс</h2>

    <div class="class-options">
      <button
        v-for="option in classOptions"
        :key="option.value"
        class="class-btn"
        :data-testid="`class-btn-${option.value}`"
        :disabled="joining"
        @click="selectClass(option.value)"
      >
        <span class="class-icon">{{ option.icon }}</span>
        <span class="class-name">{{ option.label }}</span>
        <span class="class-desc">{{ option.description }}</span>
      </button>
    </div>

    <p v-if="joining" class="joining-msg">Подключение...</p>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useSocket } from '../../composables/useSocket';
import { useAuthStore } from '../../stores/authStore';
import type { PlayerJoinPayload } from '@shared/game';

const { getSocket } = useSocket();
const authStore = useAuthStore();

const joining = ref(false);

const classOptions: Array<{
  value: 'sniper' | 'tank' | 'assault';
  label: string;
  icon: string;
  description: string;
}> = [
  {
    value: 'sniper',
    label: 'Снайпер',
    icon: '🎯',
    description: 'Дальний бой, ПКМ — прицеливание (зум ×1.6)',
  },
  {
    value: 'tank',
    label: 'Танк',
    icon: '🛡️',
    description: 'Высокое HP, Q — зарядка щита (1 сек)',
  },
  {
    value: 'assault',
    label: 'Штурмовик',
    icon: '⚡',
    description: 'Быстрый бой, Q — рывок',
  },
];

/** Name to display; use authenticated username or guest ID prefix. */
function getPlayerName(): string {
  if (authStore.user) return authStore.user.username;
  if (authStore.guestId) return `guest_${authStore.guestId.slice(0, 8)}`;
  return 'Player';
}

function selectClass(playerClass: 'sniper' | 'tank' | 'assault'): void {
  const socket = getSocket();
  if (!socket || joining.value) return;

  joining.value = true;

  const payload: PlayerJoinPayload = {
    class: playerClass,
    name: getPlayerName(),
  };
  socket.emit('playerJoin', payload);
  // App.vue transitions to GameCanvas when gameStore.localPlayerId is set
  // (set by playerSpawned event handler in useSocket.ts).
}
</script>

<style scoped>
.class-select-screen {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: #1a1a2e;
  color: #eaeaea;
  font-family: sans-serif;
}

.class-select-screen h2 {
  font-size: 2rem;
  margin-bottom: 2rem;
}

.class-options {
  display: flex;
  gap: 1.5rem;
}

.class-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 1.5rem 2rem;
  background: #16213e;
  border: 2px solid #0f3460;
  border-radius: 0.75rem;
  color: #eaeaea;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
  min-width: 160px;
}

.class-btn:hover:not(:disabled) {
  border-color: #e94560;
  background: #0f3460;
}

.class-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.class-icon {
  font-size: 2.5rem;
  margin-bottom: 0.5rem;
}

.class-name {
  font-size: 1.2rem;
  font-weight: bold;
  margin-bottom: 0.5rem;
}

.class-desc {
  font-size: 0.8rem;
  color: #a0a0b0;
  text-align: center;
}

.joining-msg {
  margin-top: 1.5rem;
  color: #a0a0b0;
}
</style>
