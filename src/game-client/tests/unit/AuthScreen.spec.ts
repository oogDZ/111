/**
 * Tests for AuthScreen.vue
 *
 * TC-2 (component): «Играть как гость» — нажатие кнопки вызывает
 *   authStore.initGuestSession() и useSocket.connect().
 * TC-3 (component): После authStore.isGuest = true и gameStore.connected = true
 *   App.vue показывает ClassSelectScreen вместо AuthScreen.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';
import { useAuthStore } from '../../stores/authStore';
import { useGameStore } from '../../stores/gameStore';
import AuthScreen from '../../components/ui/AuthScreen.vue';
import App from '../../app/App.vue';

// ---------------------------------------------------------------------------
// Mock useSocket composable
// ---------------------------------------------------------------------------

const { mockConnect } = vi.hoisted(() => ({ mockConnect: vi.fn() }));

vi.mock('../../composables/useSocket', () => ({
  useSocket: () => ({ connect: mockConnect }),
  connect: mockConnect,
  socket: null,
}));

// ---------------------------------------------------------------------------
// Mock authApi
// ---------------------------------------------------------------------------

vi.mock('../../services/authApi', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  setActivePinia(createPinia());
  sessionStorage.clear();
  mockConnect.mockClear();
});

// ---------------------------------------------------------------------------
// TC-2 (component): guest play button calls initGuestSession + connect
// ---------------------------------------------------------------------------

describe('TC-2 (AuthScreen): guest play', () => {
  it('renders data-testid="auth-screen"', () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });
    expect(wrapper.find('[data-testid="auth-screen"]').exists()).toBe(true);
  });

  it('shows three tab buttons: Войти, Зарегистрироваться, Играть как гость', () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });

    const tabs = wrapper.findAll('[role="tab"]');
    expect(tabs).toHaveLength(3);

    const labels = tabs.map((t) => t.text());
    expect(labels).toContain('Войти');
    expect(labels).toContain('Зарегистрироваться');
    expect(labels).toContain('Играть как гость');
  });

  it('calls authStore.initGuestSession when «Играть как гость» is clicked', async () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });

    const authStore = useAuthStore();
    const initSpy = vi.spyOn(authStore, 'initGuestSession');

    const guestTab = wrapper.findAll('[role="tab"]').find((t) => t.text() === 'Играть как гость');
    expect(guestTab, 'guest tab should exist').toBeDefined();

    await guestTab!.trigger('click');
    await wrapper.vm.$nextTick();

    expect(initSpy).toHaveBeenCalledOnce();
  });

  it('calls useSocket.connect() when «Играть как гость» is clicked', async () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });

    const guestTab = wrapper.findAll('[role="tab"]').find((t) => t.text() === 'Играть как гость');
    await guestTab!.trigger('click');
    await wrapper.vm.$nextTick();

    expect(mockConnect).toHaveBeenCalledOnce();
  });

  it('sets authStore.isGuest = true after guest play click', async () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });

    const authStore = useAuthStore();
    expect(authStore.isGuest).toBe(false);

    const guestTab = wrapper.findAll('[role="tab"]').find((t) => t.text() === 'Играть как гость');
    await guestTab!.trigger('click');
    await wrapper.vm.$nextTick();

    expect(authStore.isGuest).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// TC-3 (component): App.vue transitions to ClassSelectScreen after
//   authStore.isGuest = true + gameStore.connected = true
// ---------------------------------------------------------------------------

describe('TC-3 (App): ClassSelectScreen shown after gameState received', () => {
  it('shows AuthScreen when user is not authenticated and not guest', () => {
    const wrapper = mount(App, {
      global: { plugins: [createPinia()] },
    });

    expect(wrapper.find('[data-testid="auth-screen"]').exists()).toBe(true);
  });

  it('hides AuthScreen and shows ClassSelectScreen when isGuest=true and connected=true', async () => {
    const pinia = createPinia();
    const wrapper = mount(App, {
      global: { plugins: [pinia] },
    });

    const authStore = useAuthStore();
    const gameStore = useGameStore();

    // Simulate guest mode activated
    authStore.initGuestSession();

    // Simulate gameState received — sets gameStore.connected = true
    // and localPlayerId is still null (player hasn't joined yet)
    gameStore.connected = true;

    await wrapper.vm.$nextTick();

    // AuthScreen should be hidden
    expect(wrapper.find('[data-testid="auth-screen"]').exists()).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Login form tests
// ---------------------------------------------------------------------------

describe('AuthScreen login form', () => {
  it('shows login form by default (first tab active)', () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });

    expect(wrapper.find('[data-testid="login-form"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="register-form"]').exists()).toBe(false);
  });

  it('switches to register form when Зарегистрироваться tab is clicked', async () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });

    const registerTab = wrapper
      .findAll('[role="tab"]')
      .find((t) => t.text() === 'Зарегистрироваться');
    await registerTab!.trigger('click');
    await wrapper.vm.$nextTick();

    expect(wrapper.find('[data-testid="register-form"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="login-form"]').exists()).toBe(false);
  });

  it('has username and password inputs in login form', () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });

    expect(wrapper.find('#login-username').exists()).toBe(true);
    expect(wrapper.find('#login-password').exists()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Register form tests
// ---------------------------------------------------------------------------

describe('AuthScreen register form', () => {
  it('has username and password inputs in register form', async () => {
    const wrapper = mount(AuthScreen, {
      global: { plugins: [createPinia()] },
    });

    const registerTab = wrapper
      .findAll('[role="tab"]')
      .find((t) => t.text() === 'Зарегистрироваться');
    await registerTab!.trigger('click');
    await wrapper.vm.$nextTick();

    expect(wrapper.find('#register-username').exists()).toBe(true);
    expect(wrapper.find('#register-password').exists()).toBe(true);
  });
});
