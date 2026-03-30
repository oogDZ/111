/**
 * TC-71: При инициализации игрового экрана создаются 3 слоя рендеринга:
 *   canvas#behind (z:0, трейлы), svg#objects (z:1, игровые объекты),
 *   canvas#front (z:2, эффекты). Каждый слой имеет корректный z-index
 *   и размеры viewport (800×600).
 *
 * TC-4: После gameState — ClassSelectScreen отображается. После playerJoin
 *   (localPlayerId установлен) — GameCanvas монтируется, HUD с индикатором
 *   кулдауна виден.
 *
 * Fixture render_layers_init:
 *   layers: [{type: "canvas", zIndex: 0, id: "behind"},
 *            {type: "svg", zIndex: 1, id: "objects"},
 *            {type: "canvas", zIndex: 2, id: "front"}],
 *   width: 800, height: 600
 *
 * Fixture game_state_snapshot:
 *   players: [{id: "p1", name: "Player1", class: "sniper", x: 400, y: 300,
 *              angle: 0, hp: 100, maxHp: 100}],
 *   walls: [{x: 200, y: 100, width: 80, height: 200}]
 *
 * Fixture player_join_sniper:
 *   class: "sniper", name: "TestSniper"
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { useGameStore } from '../../stores/gameStore';
import { useAuthStore } from '../../stores/authStore';
import GameCanvas from '../../components/game/GameCanvas.vue';
import App from '../../app/App.vue';

// ---------------------------------------------------------------------------
// Mock useSocket — prevent real Socket.IO connection attempts.
// ---------------------------------------------------------------------------

const { mockGetSocket } = vi.hoisted(() => ({ mockGetSocket: vi.fn(() => null) }));

vi.mock('../../composables/useSocket', () => ({
  useSocket: () => ({ connect: vi.fn(), getSocket: mockGetSocket }),
  connect: vi.fn(),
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
// Setup / teardown
// ---------------------------------------------------------------------------

let pinia: ReturnType<typeof createPinia>;

beforeEach(() => {
  pinia = createPinia();
  setActivePinia(pinia);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  sessionStorage.clear();
  mockGetSocket.mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// TC-71: 3-layer rendering init (fixture: render_layers_init)
// ---------------------------------------------------------------------------

describe('TC-71: 3-layer rendering init', () => {
  it('canvas#behind exists with z-index 0 and dimensions 800×600', () => {
    const wrapper = mount(GameCanvas, {
      global: { plugins: [pinia] },
    });

    const canvas = wrapper.find('canvas#behind');
    expect(canvas.exists(), 'canvas#behind should exist in DOM').toBe(true);

    const el = canvas.element as HTMLCanvasElement;
    expect(el.width, 'canvas#behind width should be 800').toBe(800);
    expect(el.height, 'canvas#behind height should be 600').toBe(600);
    expect(el.style.zIndex, 'canvas#behind z-index should be 0').toBe('0');
  });

  it('svg#objects exists with z-index 1 and dimensions 800×600', () => {
    const wrapper = mount(GameCanvas, {
      global: { plugins: [pinia] },
    });

    const svg = wrapper.find('svg#objects');
    expect(svg.exists(), 'svg#objects should exist in DOM').toBe(true);

    const el = svg.element as SVGSVGElement;
    expect(el.getAttribute('width'), 'svg#objects width attribute should be 800').toBe('800');
    expect(el.getAttribute('height'), 'svg#objects height attribute should be 600').toBe('600');
    expect(
      (el as unknown as HTMLElement).style.zIndex,
      'svg#objects z-index should be 1',
    ).toBe('1');
  });

  it('canvas#front exists with z-index 2 and dimensions 800×600', () => {
    const wrapper = mount(GameCanvas, {
      global: { plugins: [pinia] },
    });

    const canvas = wrapper.find('canvas#front');
    expect(canvas.exists(), 'canvas#front should exist in DOM').toBe(true);

    const el = canvas.element as HTMLCanvasElement;
    expect(el.width, 'canvas#front width should be 800').toBe(800);
    expect(el.height, 'canvas#front height should be 600').toBe(600);
    expect(el.style.zIndex, 'canvas#front z-index should be 2').toBe('2');
  });

  it('layers are stacked in ascending z-index order: 0 < 1 < 2', () => {
    const wrapper = mount(GameCanvas, {
      global: { plugins: [pinia] },
    });

    const zBehind = Number((wrapper.find('canvas#behind').element as HTMLElement).style.zIndex);
    const zObjects = Number(
      (wrapper.find('svg#objects').element as unknown as HTMLElement).style.zIndex,
    );
    const zFront = Number((wrapper.find('canvas#front').element as HTMLElement).style.zIndex);

    expect(zBehind).toBeLessThan(zObjects);
    expect(zObjects).toBeLessThan(zFront);
  });
});

// ---------------------------------------------------------------------------
// TC-4: gameState → ClassSelectScreen, playerJoin → GameCanvas + HUD
// (fixtures: game_state_snapshot, player_join_sniper)
// ---------------------------------------------------------------------------

describe('TC-4: ClassSelectScreen → playerJoin → GameCanvas + HUD', () => {
  it('shows ClassSelectScreen after gameState applied (fixture: game_state_snapshot)', async () => {
    const wrapper = mount(App, {
      global: { plugins: [pinia] },
    });

    const authStore = useAuthStore();
    const gameStore = useGameStore();

    // Fixture game_state_snapshot
    const game_state_snapshot = {
      players: [
        {
          id: 'p1',
          name: 'Player1',
          class: 'sniper' as const,
          x: 400,
          y: 300,
          angle: 0,
          hp: 100,
          maxHp: 100,
        },
      ],
      walls: [{ x: 200, y: 100, width: 80, height: 200 }],
    };

    // Set guest mode to bypass auth screen.
    authStore.isGuest = true;

    // Simulate gameState received from server: connected=true, no localPlayerId yet.
    gameStore.applyGameState(game_state_snapshot);
    gameStore.connected = true;

    await wrapper.vm.$nextTick();

    expect(
      wrapper.find('[data-testid="class-select-screen"]').exists(),
      'ClassSelectScreen should be visible after gameState applied',
    ).toBe(true);
  });

  it('ClassSelectScreen has three class buttons (Снайпер, Танк, Штурмовик)', async () => {
    const wrapper = mount(App, {
      global: { plugins: [pinia] },
    });

    const authStore = useAuthStore();
    const gameStore = useGameStore();

    authStore.isGuest = true;
    gameStore.connected = true;
    gameStore.applyGameState({
      players: [],
      walls: [],
    });

    await wrapper.vm.$nextTick();

    const buttons = wrapper.findAll('[data-testid^="class-btn-"]');
    expect(buttons.length, 'should have 3 class buttons').toBe(3);

    const testIds = buttons.map((b) => b.attributes('data-testid'));
    expect(testIds).toContain('class-btn-sniper');
    expect(testIds).toContain('class-btn-tank');
    expect(testIds).toContain('class-btn-assault');
  });

  it('GameCanvas mounts and HUD is visible after playerJoin (localPlayerId set)', async () => {
    const wrapper = mount(App, {
      global: { plugins: [pinia] },
    });

    const authStore = useAuthStore();
    const gameStore = useGameStore();

    // Fixture game_state_snapshot
    const game_state_snapshot = {
      players: [
        {
          id: 'p1',
          name: 'Player1',
          class: 'sniper' as const,
          x: 400,
          y: 300,
          angle: 0,
          hp: 100,
          maxHp: 100,
        },
      ],
      walls: [{ x: 200, y: 100, width: 80, height: 200 }],
    };

    authStore.isGuest = true;
    gameStore.applyGameState(game_state_snapshot);
    gameStore.connected = true;

    await wrapper.vm.$nextTick();

    // ClassSelectScreen should be visible before playerJoin.
    expect(
      wrapper.find('[data-testid="class-select-screen"]').exists(),
      'ClassSelectScreen should be present before playerJoin',
    ).toBe(true);

    // Simulate playerSpawned: server assigns localPlayerId
    // (fixture player_join_sniper: class: "sniper", name: "TestSniper").
    gameStore.localPlayerId = 'p1';

    await wrapper.vm.$nextTick();

    // ClassSelectScreen should be gone.
    expect(
      wrapper.find('[data-testid="class-select-screen"]').exists(),
      'ClassSelectScreen should be hidden after playerJoin',
    ).toBe(false);

    // GameCanvas and HUD should be mounted.
    expect(
      wrapper.find('[data-testid="hud"]').exists(),
      'HUD should be visible after playerJoin',
    ).toBe(true);
  });

  it('HUD contains ability indicator after playerJoin (fixture: player_join_sniper)', async () => {
    const wrapper = mount(App, {
      global: { plugins: [pinia] },
    });

    const authStore = useAuthStore();
    const gameStore = useGameStore();

    // Fixture game_state_snapshot + player_join_sniper
    gameStore.applyGameState({
      players: [
        {
          id: 'p1',
          name: 'TestSniper',
          class: 'sniper' as const,
          x: 400,
          y: 300,
          angle: 0,
          hp: 100,
          maxHp: 100,
        },
      ],
      walls: [],
    });

    authStore.isGuest = true;
    gameStore.connected = true;
    gameStore.localPlayerId = 'p1';

    await wrapper.vm.$nextTick();

    // HUD ability indicator must be present.
    expect(
      wrapper.find('[data-testid="ability-indicator"]').exists(),
      'ability-indicator should be visible in HUD after playerJoin with sniper class',
    ).toBe(true);
  });
});
