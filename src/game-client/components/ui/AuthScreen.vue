<template>
  <div class="auth-screen" data-testid="auth-screen">
    <h1 class="auth-title">Multiplayer 2D Shooter</h1>

    <!-- Tab selector -->
    <div class="auth-tabs" role="tablist">
      <button
        role="tab"
        :aria-selected="mode === 'login'"
        :class="['auth-tab', { 'auth-tab--active': mode === 'login' }]"
        @click="setMode('login')"
      >
        Войти
      </button>
      <button
        role="tab"
        :aria-selected="mode === 'register'"
        :class="['auth-tab', { 'auth-tab--active': mode === 'register' }]"
        @click="setMode('register')"
      >
        Зарегистрироваться
      </button>
      <button
        role="tab"
        :aria-selected="mode === 'guest'"
        :class="['auth-tab', { 'auth-tab--active': mode === 'guest' }]"
        @click="handleGuestPlay"
      >
        Играть как гость
      </button>
    </div>

    <!-- Login form -->
    <form
      v-if="mode === 'login'"
      class="auth-form"
      data-testid="login-form"
      @submit.prevent="handleLogin"
    >
      <div class="auth-field">
        <label for="login-username">Имя пользователя</label>
        <input
          id="login-username"
          v-model="loginForm.username"
          type="text"
          autocomplete="username"
          required
          :disabled="loading"
        />
      </div>
      <div class="auth-field">
        <label for="login-password">Пароль</label>
        <input
          id="login-password"
          v-model="loginForm.password"
          type="password"
          autocomplete="current-password"
          required
          :disabled="loading"
        />
      </div>
      <p v-if="errorMessage" class="auth-error" role="alert">
        {{ errorMessage }}
      </p>
      <button type="submit" class="auth-submit" :disabled="loading">
        {{ loading ? 'Вход...' : 'Войти' }}
      </button>
    </form>

    <!-- Register form -->
    <form
      v-else-if="mode === 'register'"
      class="auth-form"
      data-testid="register-form"
      @submit.prevent="handleRegister"
    >
      <div class="auth-field">
        <label for="register-username">Имя пользователя</label>
        <input
          id="register-username"
          v-model="registerForm.username"
          type="text"
          autocomplete="username"
          required
          :disabled="loading"
        />
      </div>
      <div class="auth-field">
        <label for="register-password">Пароль</label>
        <input
          id="register-password"
          v-model="registerForm.password"
          type="password"
          autocomplete="new-password"
          required
          :disabled="loading"
        />
      </div>
      <p v-if="errorMessage" class="auth-error" role="alert">
        {{ errorMessage }}
      </p>
      <button type="submit" class="auth-submit" :disabled="loading">
        {{ loading ? 'Регистрация...' : 'Зарегистрироваться' }}
      </button>
    </form>

    <!-- Guest mode: no form, action happens on tab click -->
    <div
      v-else-if="mode === 'guest'"
      class="auth-guest"
      data-testid="guest-panel"
    >
      <p v-if="loading">Подключение...</p>
      <p v-if="errorMessage" class="auth-error" role="alert">
        {{ errorMessage }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive } from 'vue';
import { useAuthStore } from '../../stores/authStore';
import { useSocket } from '../../composables/useSocket';
import { login, register, getMe } from '../../services/authApi';

type AuthMode = 'login' | 'register' | 'guest';

const authStore = useAuthStore();
const { connect } = useSocket();

const mode = ref<AuthMode>('login');
const loading = ref(false);
const errorMessage = ref('');

const loginForm = reactive({ username: '', password: '' });
const registerForm = reactive({ username: '', password: '' });

function setMode(newMode: AuthMode): void {
  mode.value = newMode;
  errorMessage.value = '';
}

/**
 * «Играть как гость» (TC-2, TC-3):
 * - initGuestSession() → guestId in sessionStorage
 * - connect() with guestId query param (no JWT)
 * - App.vue transitions to ClassSelectScreen after gameState arrives
 */
async function handleGuestPlay(): Promise<void> {
  setMode('guest');
  loading.value = true;
  errorMessage.value = '';

  try {
    authStore.initGuestSession();
    connect();
  } catch {
    errorMessage.value = 'Не удалось подключиться. Попробуйте снова.';
    loading.value = false;
  }

  // Transition to ClassSelectScreen is handled by App.vue:
  // authStore.isGuest becomes true → showAuthScreen = false → showClassSelect
  // when gameStore.connected becomes true after receiving gameState event.
  loading.value = false;
}

/**
 * «Войти»:
 * - POST /api/v1/auth/login → on 200: GET /api/v1/auth/me → save to authStore
 * - connect() — JWT cookie sent automatically by browser
 * - Errors: 401 → show error; 422 → show validation error
 */
async function handleLogin(): Promise<void> {
  loading.value = true;
  errorMessage.value = '';

  const loginResult = await login(loginForm.username, loginForm.password);

  if (!loginResult.ok) {
    loading.value = false;
    if (loginResult.status === 401) {
      errorMessage.value = 'Неверное имя пользователя или пароль.';
    } else if (loginResult.status === 422) {
      errorMessage.value = 'Проверьте правильность введённых данных.';
    } else {
      errorMessage.value = 'Ошибка входа. Попробуйте снова.';
    }
    return;
  }

  const meResult = await getMe();
  if (meResult.ok) {
    authStore.setUser({ id: meResult.data.id, username: meResult.data.username });
  } else {
    // Fallback: use data from login response if getMe fails
    authStore.setUser({ id: loginResult.data.id, username: loginResult.data.username });
  }

  connect();
  loading.value = false;
}

/**
 * «Зарегистрироваться»:
 * - POST /api/v1/auth/register → on 201: auto-login → connect()
 * - Errors: 409 → username taken; 422 → validation error
 */
async function handleRegister(): Promise<void> {
  loading.value = true;
  errorMessage.value = '';

  const registerResult = await register(registerForm.username, registerForm.password);

  if (!registerResult.ok) {
    loading.value = false;
    if (registerResult.status === 409) {
      errorMessage.value = 'Это имя пользователя уже занято.';
    } else if (registerResult.status === 422) {
      errorMessage.value = 'Проверьте правильность введённых данных.';
    } else {
      errorMessage.value = 'Ошибка регистрации. Попробуйте снова.';
    }
    return;
  }

  // Auto-login after successful registration (deps: 43.4)
  const loginResult = await login(registerForm.username, registerForm.password);

  if (!loginResult.ok) {
    loading.value = false;
    errorMessage.value = 'Регистрация выполнена. Войдите вручную.';
    setMode('login');
    return;
  }

  const meResult = await getMe();
  if (meResult.ok) {
    authStore.setUser({ id: meResult.data.id, username: meResult.data.username });
  } else {
    authStore.setUser({ id: loginResult.data.id, username: loginResult.data.username });
  }

  connect();
  loading.value = false;
}
</script>

<style scoped>
.auth-screen {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: #1a1a2e;
  color: #eee;
  font-family: sans-serif;
}

.auth-title {
  margin-bottom: 1.5rem;
  font-size: 2rem;
  color: #e94560;
}

.auth-tabs {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
}

.auth-tab {
  padding: 0.5rem 1rem;
  border: 2px solid #444;
  border-radius: 4px;
  background: transparent;
  color: #aaa;
  cursor: pointer;
  transition: all 0.2s;
}

.auth-tab--active {
  border-color: #e94560;
  color: #e94560;
}

.auth-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 300px;
}

.auth-field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.auth-field label {
  font-size: 0.875rem;
  color: #aaa;
}

.auth-field input {
  padding: 0.5rem;
  border: 1px solid #444;
  border-radius: 4px;
  background: #16213e;
  color: #eee;
  font-size: 1rem;
}

.auth-field input:disabled {
  opacity: 0.5;
}

.auth-submit {
  padding: 0.75rem;
  border: none;
  border-radius: 4px;
  background: #e94560;
  color: #fff;
  font-size: 1rem;
  cursor: pointer;
}

.auth-submit:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.auth-error {
  color: #ff6b6b;
  font-size: 0.875rem;
  margin: 0;
}

.auth-guest {
  min-height: 100px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
}
</style>
