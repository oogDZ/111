/**
 * TC-16: applyDelta с leaderboard_state → store.leaderboard отсортирован по kills DESC.
 * TC-17: camera clamp при playerPos={x:1200,y:900} → cameraX=800, cameraY=600.
 * TC-18: toggleFullscreen вызывает document.documentElement.requestFullscreen (мок);
 *        повторное нажатие вызывает document.exitFullscreen.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useGameStore } from '../../stores/gameStore';
import { computeCamera, MAP_SIZE } from '../../composables/useRenderer';

// ---------------------------------------------------------------------------
// TC-16: applyDelta → leaderboard sorted by kills DESC
// ---------------------------------------------------------------------------

describe('TC-16: leaderboard sorted by kills DESC after applyDelta', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('sorts leaderboard by kills DESC when applying delta with leaderboard_state fixture', () => {
    const gameStore = useGameStore();

    // leaderboard_state fixture (entries intentionally unsorted)
    gameStore.applyDelta({
      players: [],
      projectiles: [],
      leaderboard: [
        { id: 'p1', name: 'Player1', kills: 1 },
        { id: 'p2', name: 'Player2', kills: 3 },
        { id: 'p3', name: 'Player3', kills: 0 },
      ],
    });

    const kills = gameStore.leaderboard.map((e) => e.kills);
    expect(kills).toEqual([3, 1, 0]);
  });

  it('first leaderboard entry has the highest kills count', () => {
    const gameStore = useGameStore();

    gameStore.applyDelta({
      players: [],
      projectiles: [],
      leaderboard: [
        { id: 'p2', name: 'Player2', kills: 3 },
        { id: 'p1', name: 'Player1', kills: 1 },
      ],
    });

    expect(gameStore.leaderboard[0].id).toBe('p2');
    expect(gameStore.leaderboard[0].kills).toBe(3);
  });

  it('handles equal kills (stable relative order not required, all present)', () => {
    const gameStore = useGameStore();

    gameStore.applyDelta({
      players: [],
      projectiles: [],
      leaderboard: [
        { id: 'p1', name: 'Player1', kills: 2 },
        { id: 'p2', name: 'Player2', kills: 2 },
      ],
    });

    // Both entries are present; both have kills=2
    expect(gameStore.leaderboard).toHaveLength(2);
    expect(gameStore.leaderboard.every((e) => e.kills === 2)).toBe(true);
  });

  it('does not mutate the original leaderboard payload array', () => {
    const gameStore = useGameStore();

    const payload = {
      players: [] as never[],
      projectiles: [] as never[],
      leaderboard: [
        { id: 'p3', name: 'Player3', kills: 0 },
        { id: 'p1', name: 'Player1', kills: 5 },
        { id: 'p2', name: 'Player2', kills: 2 },
      ],
    };

    const originalOrder = payload.leaderboard.map((e) => e.id);
    gameStore.applyDelta(payload);

    // Original payload order unchanged
    expect(payload.leaderboard.map((e) => e.id)).toEqual(originalOrder);
  });
});

// ---------------------------------------------------------------------------
// TC-17: computeCamera — viewport clamping to map bounds
// ---------------------------------------------------------------------------

describe('TC-17: camera clamp (computeCamera)', () => {
  it('centres viewport on playerPos={x:1200,y:900} → cameraX=800, cameraY=600', () => {
    // viewport_movement fixture: playerPos={x:1200,y:900}, viewportSize={w:800,h:600}
    const cam = computeCamera({ x: 1200, y: 900 });
    // cameraX = clamp(1200 - 400, 0, 2400-800) = clamp(800, 0, 1600) = 800
    // cameraY = clamp(900  - 300, 0, 1800-600) = clamp(600, 0, 1200) = 600
    expect(cam.x).toBe(800);
    expect(cam.y).toBe(600);
  });

  it('clamps to 0 when player is near top-left corner', () => {
    const cam = computeCamera({ x: 50, y: 50 });
    expect(cam.x).toBe(0);
    expect(cam.y).toBe(0);
  });

  it('clamps to max (MAP_W - 800, MAP_H - 600) when player is near bottom-right corner', () => {
    const cam = computeCamera({ x: MAP_SIZE.w - 10, y: MAP_SIZE.h - 10 });
    expect(cam.x).toBe(MAP_SIZE.w - 800);
    expect(cam.y).toBe(MAP_SIZE.h - 600);
  });

  it('player at exact map centre returns expected camera position', () => {
    const cam = computeCamera({ x: MAP_SIZE.w / 2, y: MAP_SIZE.h / 2 });
    // centre: x=1200, y=900 → camera=(800,600) as per viewport_movement fixture
    expect(cam.x).toBe(800);
    expect(cam.y).toBe(600);
  });
});

// ---------------------------------------------------------------------------
// TC-18: toggleFullscreen — calls requestFullscreen / exitFullscreen
// ---------------------------------------------------------------------------

describe('TC-18: toggleFullscreen via useFullscreen composable', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    // Reset fullscreenElement to null
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      writable: true,
      configurable: true,
    });
  });

  it('calls document.documentElement.requestFullscreen when NOT in fullscreen', async () => {
    // fullscreen_toggle fixture: isFullscreen=false
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      writable: true,
      configurable: true,
    });

    const requestFullscreenMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      value: requestFullscreenMock,
      writable: true,
      configurable: true,
    });

    // Import the composable (must be inside test to get fresh instance with vi.stubGlobal support)
    const { useFullscreen } = await import('../../composables/useFullscreen');

    // Mount a minimal Vue component scope to avoid onUnmounted lifecycle error
    const { createApp, defineComponent } = await import('vue');
    const { createPinia } = await import('pinia');

    let toggleFn: (() => void) | undefined;
    const TestComponent = defineComponent({
      setup() {
        const { toggleFullscreen } = useFullscreen();
        toggleFn = toggleFullscreen;
      },
      template: '<div/>',
    });

    const app = createApp(TestComponent);
    app.use(createPinia());
    const mountEl = document.createElement('div');
    document.body.appendChild(mountEl);
    app.mount(mountEl);

    toggleFn!();

    expect(requestFullscreenMock).toHaveBeenCalledOnce();

    app.unmount();
    document.body.removeChild(mountEl);
  });

  it('calls document.exitFullscreen when already in fullscreen', async () => {
    // Simulate already in fullscreen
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

    const { useFullscreen } = await import('../../composables/useFullscreen');
    const { createApp, defineComponent } = await import('vue');
    const { createPinia } = await import('pinia');

    let toggleFn: (() => void) | undefined;
    const TestComponent = defineComponent({
      setup() {
        const { toggleFullscreen } = useFullscreen();
        toggleFn = toggleFullscreen;
      },
      template: '<div/>',
    });

    const app = createApp(TestComponent);
    app.use(createPinia());
    const mountEl = document.createElement('div');
    document.body.appendChild(mountEl);
    app.mount(mountEl);

    toggleFn!();

    expect(exitFullscreenMock).toHaveBeenCalledOnce();

    app.unmount();
    document.body.removeChild(mountEl);
  });

  it('isFullscreen reflects document.fullscreenElement state via fullscreenchange event', async () => {
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      writable: true,
      configurable: true,
    });

    const { useFullscreen } = await import('../../composables/useFullscreen');
    const { createApp, defineComponent, ref: vueRef } = await import('vue');
    const { createPinia } = await import('pinia');

    let isFullscreenRef: ReturnType<typeof vueRef<boolean>> | undefined;
    const TestComponent = defineComponent({
      setup() {
        const { isFullscreen } = useFullscreen();
        isFullscreenRef = isFullscreen;
      },
      template: '<div/>',
    });

    const app = createApp(TestComponent);
    app.use(createPinia());
    const mountEl = document.createElement('div');
    document.body.appendChild(mountEl);
    app.mount(mountEl);

    // Initially not fullscreen
    expect(isFullscreenRef!.value).toBe(false);

    // Simulate entering fullscreen
    Object.defineProperty(document, 'fullscreenElement', {
      value: document.documentElement,
      writable: true,
      configurable: true,
    });
    document.dispatchEvent(new Event('fullscreenchange'));

    expect(isFullscreenRef!.value).toBe(true);

    // Simulate exiting fullscreen
    Object.defineProperty(document, 'fullscreenElement', {
      value: null,
      writable: true,
      configurable: true,
    });
    document.dispatchEvent(new Event('fullscreenchange'));

    expect(isFullscreenRef!.value).toBe(false);

    app.unmount();
    document.body.removeChild(mountEl);
  });
});
