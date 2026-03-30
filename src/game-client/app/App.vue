<template>
  <div id="root">
    <!-- Auth screen: shown when user is not authenticated and not a guest -->
    <AuthScreen v-if="showAuthScreen" />

    <!-- Class select: shown after connection established but before playerJoin -->
    <ClassSelectScreen v-else-if="showClassSelect" />

    <!-- Game canvas: shown after playerJoin -->
    <GameCanvas v-else />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useAuthStore } from '../stores/authStore';
import { useGameStore } from '../stores/gameStore';
import AuthScreen from '../components/ui/AuthScreen.vue';
import ClassSelectScreen from '../components/ui/ClassSelectScreen.vue';
import GameCanvas from '../components/game/GameCanvas.vue';

const authStore = useAuthStore();
const gameStore = useGameStore();

/**
 * Show auth screen when user is neither authenticated nor in guest mode.
 */
const showAuthScreen = computed(
  () => !authStore.user && !authStore.isGuest,
);

/**
 * Show class selection when connected but local player has not joined yet.
 * Connected is true after receiving gameState event from game-server.
 */
const showClassSelect = computed(
  () => gameStore.connected && !gameStore.localPlayerId,
);
</script>
