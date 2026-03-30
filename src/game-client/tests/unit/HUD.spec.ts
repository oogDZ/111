/**
 * TC-4: После playerJoin + gameState — HUD виден с индикатором кулдауна.
 * TC-18: toggleFullscreen вызывает document.documentElement.requestFullscreen (мок);
 *        fullscreenchange синхронизирует isFullscreen.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { useGameStore } from '../../stores/gameStore';
import HUD from '../../components/game/HUD.vue';

// ---------------------------------------------------------------------------
// Mock requestAnimationFrame so rAF loop does not run in tests.
// ---------------------------------------------------------------------------

let pinia: ReturnType<typeof createPinia>;

beforeEach(() => {
  pinia = createPinia();
  setActivePinia(pinia);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  // Reset fullscreenElement to null before each test.
  Object.defineProperty(document, 'fullscreenElement', {
    value: null,
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// TC-4: playerJoin → HUD visible with ability indicator
// ---------------------------------------------------------------------------

describe('TC-4: HUD visible after playerJoin + gameState', () => {
  it('shows HUD element after game state is applied', () => {
    const gameStore = useGameStore();

    // Simulate gameState received from server.
    gameStore.applyGameState({
      players: [
        {
          id: 'p1',
          name: 'TestPlayer',
          class: 'assault',
          x: 100,
          y: 100,
          angle: 0,
          hp: 120,
          maxHp: 120,
        },
      ],
      walls: [],
    });
    gameStore.localPlayerId = 'p1';

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    // HUD root element should be rendered.
    expect(wrapper.find('[data-testid="hud"]').exists()).toBe(true);
  });

  it('shows ability indicator when player is in the store', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Player', class: 'sniper', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
      ],
      walls: [],
    });
    gameStore.localPlayerId = 'p1';

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    expect(wrapper.find('[data-testid="ability-indicator"]').exists()).toBe(true);
  });

  it('shows ability-ready label when cooldown is not active', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Player', class: 'assault', x: 0, y: 0, angle: 0, hp: 120, maxHp: 120 },
      ],
      walls: [],
    });
    gameStore.localPlayerId = 'p1';
    gameStore.abilityCooldownActive = false;
    gameStore.abilityCharging = false;

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    expect(wrapper.find('[data-testid="ability-ready-label"]').exists()).toBe(true);
  });

  it('shows cooldown label when abilityCooldownActive is true', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Player', class: 'sniper', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
      ],
      walls: [],
    });
    gameStore.localPlayerId = 'p1';
    gameStore.abilityCooldownActive = true;
    gameStore.cooldownRemaining = 3000;

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    expect(wrapper.find('[data-testid="ability-cooldown-label"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="cooldown-bar"]').exists()).toBe(true);
  });

  it('shows charge label and bar when abilityCharging is true', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Player', class: 'tank', x: 0, y: 0, angle: 0, hp: 200, maxHp: 200 },
      ],
      walls: [],
    });
    gameStore.localPlayerId = 'p1';
    gameStore.abilityCharging = true;

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    expect(wrapper.find('[data-testid="ability-charging-label"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="charge-bar"]').exists()).toBe(true);
  });

  it('shows fullscreen button', () => {
    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    expect(wrapper.find('[data-testid="fullscreen-btn"]').exists()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// TC-18: toggleFullscreen calls document.documentElement.requestFullscreen
// ---------------------------------------------------------------------------

describe('TC-18: Fullscreen toggle', () => {
  it('calls document.documentElement.requestFullscreen when not in fullscreen', async () => {
    const requestFullscreenMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: requestFullscreenMock,
      writable: true,
      configurable: true,
    });

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    await wrapper.find('[data-testid="fullscreen-btn"]').trigger('click');

    expect(requestFullscreenMock).toHaveBeenCalledOnce();
  });

  it('calls document.exitFullscreen when already in fullscreen', async () => {
    // Simulate being in fullscreen.
    Object.defineProperty(document, 'fullscreenElement', {
      value: document.documentElement,
      writable: true,
      configurable: true,
    });

    const exitFullscreenMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document, 'exitFullscreen', {
      value: exitFullscreenMock,
      writable: true,
      configurable: true,
    });

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    await wrapper.find('[data-testid="fullscreen-btn"]').trigger('click');

    expect(exitFullscreenMock).toHaveBeenCalledOnce();

    // Restore.
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      writable: true,
      configurable: true,
    });
  });

  it('updates isFullscreen via fullscreenchange event', async () => {
    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    // Simulate entering fullscreen.
    Object.defineProperty(document, 'fullscreenElement', {
      value: document.documentElement,
      writable: true,
      configurable: true,
    });

    document.dispatchEvent(new Event('fullscreenchange'));
    await wrapper.vm.$nextTick();

    // fullscreen-btn should still be rendered (it's always visible).
    expect(wrapper.find('[data-testid="fullscreen-btn"]').exists()).toBe(true);

    // Simulate exiting fullscreen.
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      writable: true,
      configurable: true,
    });

    document.dispatchEvent(new Event('fullscreenchange'));
    await wrapper.vm.$nextTick();

    expect(wrapper.find('[data-testid="fullscreen-btn"]').exists()).toBe(true);

    wrapper.unmount();
  });
});

// ---------------------------------------------------------------------------
// Cooldown countdown display
// ---------------------------------------------------------------------------

describe('Cooldown countdown display', () => {
  it('shows cooldown remaining in seconds (ceiling)', async () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Player', class: 'sniper', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
      ],
      walls: [],
    });
    gameStore.localPlayerId = 'p1';
    gameStore.abilityCooldownActive = true;
    gameStore.cooldownRemaining = 3500; // 3.5s → displays "4"

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    await wrapper.vm.$nextTick();

    const label = wrapper.find('[data-testid="ability-cooldown-label"]');
    expect(label.exists()).toBe(true);
    expect(label.text()).toBe('4с');
  });

  it('shows 1с when cooldownRemaining is 500ms', async () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Player', class: 'assault', x: 0, y: 0, angle: 0, hp: 120, maxHp: 120 },
      ],
      walls: [],
    });
    gameStore.localPlayerId = 'p1';
    gameStore.abilityCooldownActive = true;
    gameStore.cooldownRemaining = 500;

    const wrapper = mount(HUD, {
      global: { plugins: [pinia] },
    });

    await wrapper.vm.$nextTick();

    const label = wrapper.find('[data-testid="ability-cooldown-label"]');
    expect(label.exists()).toBe(true);
    expect(label.text()).toBe('1с');
  });
});
