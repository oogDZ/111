/**
 * TC-12: gameStateDelta → SvgLayer перерисовывает позиции игроков и HP-бары.
 * TC-15: playerLeft fixture → <circle> с playerId отсутствует в DOM.
 * TC-16: leaderboard передаётся в CanvasFront через props (SvgLayer не рисует leaderboard).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { useGameStore } from '../../stores/gameStore';
import SvgLayer from '../../components/game/SvgLayer.vue';
import type { InterpolatedPlayer } from '../../composables/useRenderer';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Create a minimal InterpolatedPlayer fixture. */
function makeInterpolatedPlayer(
  id: string,
  x: number,
  y: number,
  angle = 0,
): InterpolatedPlayer {
  return { id, x, y, angle };
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let pinia: ReturnType<typeof createPinia>;

beforeEach(() => {
  pinia = createPinia();
  setActivePinia(pinia);
});

// ---------------------------------------------------------------------------
// TC-12: gameStateDelta → positions and HP bars redrawn
// ---------------------------------------------------------------------------

describe('TC-12: SvgLayer renders players and HP bars from gameStateDelta', () => {
  it('renders a <circle r="16"> for each interpolated player', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Alice', class: 'assault', x: 405, y: 302, hp: 90, maxHp: 100, angle: 0 },
      ],
      walls: [],
    });

    const interpolatedPlayers: InterpolatedPlayer[] = [makeInterpolatedPlayer('p1', 405, 302)];

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(0,0)',
        interpolatedPlayers,
      },
    });

    // Player body circle
    const circle = wrapper.find('circle[data-id="p1"]');
    expect(circle.exists(), 'player circle should exist').toBe(true);
    expect(circle.attributes('r'), 'player circle radius should be 16').toBe('16');
    expect(circle.attributes('cx'), 'player cx should match interpolated x').toBe('405');
    expect(circle.attributes('cy'), 'player cy should match interpolated y').toBe('302');
  });

  it('renders HP bar with width proportional to hp/maxHp', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Alice', class: 'assault', x: 405, y: 302, hp: 90, maxHp: 100, angle: 0 },
      ],
      walls: [],
    });

    const interpolatedPlayers: InterpolatedPlayer[] = [makeInterpolatedPlayer('p1', 405, 302)];

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(0,0)',
        interpolatedPlayers,
      },
    });

    // HP bar fill rect
    const hpBar = wrapper.find('[data-hp-bar="p1"]');
    expect(hpBar.exists(), 'HP bar should exist for player p1').toBe(true);

    // hp=90, maxHp=100 → width = 90/100 * 30 = 27
    const width = parseFloat(hpBar.attributes('width') ?? '0');
    expect(width).toBeCloseTo(27, 1);
  });

  it('updates player position when interpolatedPlayers prop changes', async () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Alice', class: 'assault', x: 100, y: 100, hp: 100, maxHp: 100, angle: 0 },
      ],
      walls: [],
    });

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(0,0)',
        interpolatedPlayers: [makeInterpolatedPlayer('p1', 100, 100)],
      },
    });

    // Update positions (simulating gameStateDelta + new interpolation frame)
    await wrapper.setProps({
      interpolatedPlayers: [makeInterpolatedPlayer('p1', 405, 302)],
    });

    const circle = wrapper.find('circle[data-id="p1"]');
    expect(circle.attributes('cx')).toBe('405');
    expect(circle.attributes('cy')).toBe('302');
  });

  it('renders <rect> for each wall', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [],
      walls: [
        { x: 10, y: 20, width: 50, height: 30 },
        { x: 100, y: 200, width: 80, height: 40 },
      ],
    });

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(0,0)',
        interpolatedPlayers: [],
      },
    });

    // Two walls rendered as <rect>
    const rects = wrapper.findAll('rect').filter((r) => !r.attributes('data-hp-bar'));
    // Filter only wall rects (exclude HP bar rects which have fill=#333 or fill=#0f0)
    const wallRects = wrapper.findAll('rect[fill="#555"]');
    expect(wallRects.length).toBe(2);
  });

  it('renders <circle r="4"> for each projectile', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({ players: [], walls: [] });
    gameStore.applyDelta({
      players: [],
      projectiles: [
        { id: 'proj1', ownerId: 'p1', x: 300, y: 400, angle: 0.5, type: 'normal' },
      ],
      leaderboard: [],
    });

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(0,0)',
        interpolatedPlayers: [],
      },
    });

    const projCircle = wrapper.find('circle[data-id="proj1"]');
    expect(projCircle.exists(), 'projectile circle should exist').toBe(true);
    expect(projCircle.attributes('r')).toBe('4');
  });

  it('HP bar fill is full (width=30) when hp equals maxHp', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p2', name: 'Bob', class: 'tank', x: 200, y: 200, hp: 200, maxHp: 200, angle: 0 },
      ],
      walls: [],
    });

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(0,0)',
        interpolatedPlayers: [makeInterpolatedPlayer('p2', 200, 200)],
      },
    });

    const hpBar = wrapper.find('[data-hp-bar="p2"]');
    const width = parseFloat(hpBar.attributes('width') ?? '0');
    expect(width).toBeCloseTo(30, 1);
  });
});

// ---------------------------------------------------------------------------
// TC-15: playerLeft → circle removed from DOM
// ---------------------------------------------------------------------------

describe('TC-15: playerLeft → player circle removed from DOM', () => {
  it('removes <circle> for a player after removePlayer is called', async () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Alice', class: 'assault', x: 100, y: 100, hp: 100, maxHp: 100, angle: 0 },
        { id: 'p3', name: 'Charlie', class: 'sniper', x: 200, y: 200, hp: 80, maxHp: 100, angle: 0 },
      ],
      walls: [],
    });

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(0,0)',
        interpolatedPlayers: [
          makeInterpolatedPlayer('p1', 100, 100),
          makeInterpolatedPlayer('p3', 200, 200),
        ],
      },
    });

    // Verify p3 circle exists before playerLeft
    expect(wrapper.find('circle[data-id="p3"]').exists()).toBe(true);

    // Simulate playerLeft: remove from store + update interpolatedPlayers prop
    gameStore.removePlayer('p3');
    await wrapper.setProps({
      interpolatedPlayers: [makeInterpolatedPlayer('p1', 100, 100)],
    });
    await wrapper.vm.$nextTick();

    // p3 circle should be gone
    expect(wrapper.find('circle[data-id="p3"]').exists(), 'p3 circle should be removed').toBe(false);
    // p1 circle should still be present
    expect(wrapper.find('circle[data-id="p1"]').exists()).toBe(true);
  });

  it('gameStore.players does not contain removed playerId', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({
      players: [
        { id: 'p1', name: 'Alice', class: 'assault', x: 0, y: 0, hp: 100, maxHp: 100, angle: 0 },
        { id: 'p3', name: 'Charlie', class: 'sniper', x: 0, y: 0, hp: 80, maxHp: 100, angle: 0 },
      ],
      walls: [],
    });

    // player_left_event fixture: playerId = "p3"
    gameStore.removePlayer('p3');

    expect(gameStore.players.some((p) => p.id === 'p3')).toBe(false);
    expect(gameStore.players.some((p) => p.id === 'p1')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// TC-16: leaderboard is not rendered by SvgLayer (passed via gameStore only)
// ---------------------------------------------------------------------------

describe('TC-16: SvgLayer does not render leaderboard', () => {
  it('does not render leaderboard entries in SVG', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({ players: [], walls: [] });
    gameStore.applyDelta({
      players: [],
      projectiles: [],
      leaderboard: [
        { id: 'p1', name: 'Alice', kills: 5 },
        { id: 'p2', name: 'Bob', kills: 3 },
      ],
    });

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(0,0)',
        interpolatedPlayers: [],
      },
    });

    // SvgLayer should have no text elements (leaderboard rendered by CanvasFront)
    const textElements = wrapper.findAll('text');
    expect(textElements.length).toBe(0);
  });

  it('leaderboard is accessible in gameStore for CanvasFront consumption', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({ players: [], walls: [] });
    gameStore.applyDelta({
      players: [],
      projectiles: [],
      leaderboard: [
        { id: 'p1', name: 'Alice', kills: 5 },
        { id: 'p2', name: 'Bob', kills: 3 },
      ],
    });

    // Verify leaderboard is sorted by kills DESC and accessible
    expect(gameStore.leaderboard).toHaveLength(2);
    expect(gameStore.leaderboard[0].kills).toBeGreaterThanOrEqual(gameStore.leaderboard[1].kills);
    expect(gameStore.leaderboard[0].name).toBe('Alice');
  });
});

// ---------------------------------------------------------------------------
// Camera transform
// ---------------------------------------------------------------------------

describe('Camera transform applied to SVG group', () => {
  it('applies cameraTransform to the <g> element', () => {
    const gameStore = useGameStore();
    gameStore.applyGameState({ players: [], walls: [] });

    const wrapper = mount(SvgLayer, {
      global: { plugins: [pinia] },
      props: {
        cameraTransform: 'translate(-400,-300)',
        interpolatedPlayers: [],
      },
    });

    const g = wrapper.find('g');
    expect(g.exists()).toBe(true);
    expect(g.attributes('transform')).toBe('translate(-400,-300)');
  });
});
