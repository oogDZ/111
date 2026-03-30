/**
 * TC-5: throttle WASD: два keydown за 30ms → один playerMove emit
 * TC-6: mousedown ЛКМ → playerShoot({type: "normal"}) эмитируется
 * TC-7: mousedown ПКМ (Снайпер) → zoom ×1.6
 * TC-8: Q при готовом кулдауне (Снайпер) → emit playerAbility({class: "sniper"})
 * TC-9: Q (Танк) → показывает indikator 1c, затем emit
 * TC-10: Q (Штурмовик) → emit мгновенно
 *        Q при активном кулдауне → emit не вызывается
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useGameStore } from '../../stores/gameStore';

// ---------------------------------------------------------------------------
// Mock socket.io-client
// ---------------------------------------------------------------------------

const mockSocket = {
  emit: vi.fn(),
  connected: true,
  on: vi.fn(),
};

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocket),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Create a minimal canvas-like HTMLElement stub for event attachment. */
function makeCanvas(): HTMLElement {
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    right: 800,
    bottom: 600,
    width: 800,
    height: 600,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  return el;
}

/** Fire a KeyboardEvent on window. */
function fireKey(type: 'keydown' | 'keyup', key: string): void {
  window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true }));
}

/** Fire a MouseEvent on the target element. */
function fireMouse(
  target: HTMLElement,
  type: 'mousedown' | 'mouseup' | 'mousemove',
  button: number,
  x = 400,
  y = 300,
): void {
  target.dispatchEvent(
    new MouseEvent(type, { button, clientX: x, clientY: y, bubbles: true }),
  );
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  setActivePinia(createPinia());
  vi.useFakeTimers();
  mockSocket.emit.mockClear();
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// TC-5: WASD throttle — two keydowns within 30ms → one playerMove emit
// ---------------------------------------------------------------------------

describe('TC-5: WASD throttle', () => {
  it('emits playerMove once per 50ms tick regardless of keydown frequency', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const canvas = makeCanvas();
    const { teardown } = useGameInput(mockSocket as never, canvas, { x: 100, y: 100 });

    // Press W twice within 30ms (before the 50ms throttle fires).
    fireKey('keydown', 'w');
    fireKey('keydown', 'w'); // duplicate — no extra emit

    expect(mockSocket.emit).not.toHaveBeenCalled();

    // Advance 50ms — one tick fires.
    vi.advanceTimersByTime(50);

    // Exactly one playerMove should have been emitted.
    const moveCalls = mockSocket.emit.mock.calls.filter(([e]) => e === 'playerMove');
    expect(moveCalls).toHaveLength(1);

    // Advance another 50ms without releasing W.
    vi.advanceTimersByTime(50);

    const moveCalls2 = mockSocket.emit.mock.calls.filter(([e]) => e === 'playerMove');
    expect(moveCalls2).toHaveLength(2);

    teardown();
  });

  it('does not emit playerMove when no movement key is held', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const canvas = makeCanvas();
    const { teardown } = useGameInput(mockSocket as never, canvas, { x: 0, y: 0 });

    vi.advanceTimersByTime(200);

    const moveCalls = mockSocket.emit.mock.calls.filter(([e]) => e === 'playerMove');
    expect(moveCalls).toHaveLength(0);

    teardown();
  });
});

// ---------------------------------------------------------------------------
// TC-6: ЛКМ mousedown → playerShoot({type: "normal"})
// ---------------------------------------------------------------------------

describe('TC-6: ЛКМ shoots with type normal', () => {
  it('emits playerShoot with type normal on left mouse button press', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const canvas = makeCanvas();
    const { teardown } = useGameInput(mockSocket as never, canvas, { x: 200, y: 150 });

    fireMouse(canvas, 'mousedown', 0, 500, 400);

    expect(mockSocket.emit).toHaveBeenCalledOnce();
    const [event, payload] = mockSocket.emit.mock.calls[0];
    expect(event).toBe('playerShoot');
    expect(payload).toMatchObject({ type: 'normal' });

    teardown();
  });
});

// ---------------------------------------------------------------------------
// TC-7: ПКМ (Снайпер) → zoom ×1.6
// ---------------------------------------------------------------------------

describe('TC-7: ПКМ Sniper zoom', () => {
  it('applies CSS scale(1.6) on canvas wrapper when Sniper presses ПКМ', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const gameStore = useGameStore();

    // Set up a sniper as local player.
    gameStore.localPlayerId = 'player1';
    gameStore.players = [
      { id: 'player1', name: 'Test', class: 'sniper', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
    ];

    // Wrap canvas in a wrapper with the expected class.
    const wrapper = document.createElement('div');
    wrapper.className = 'game-canvas-wrapper';
    const canvas = makeCanvas();
    wrapper.appendChild(canvas);
    document.body.appendChild(wrapper);

    const { teardown } = useGameInput(mockSocket as never, canvas, { x: 0, y: 0 });

    fireMouse(canvas, 'mousedown', 2);

    expect(wrapper.style.transform).toBe('scale(1.6)');

    // Release ПКМ — zoom should reset.
    fireMouse(canvas, 'mouseup', 2);
    expect(wrapper.style.transform).toBe('');

    teardown();
    document.body.removeChild(wrapper);
  });

  it('does not zoom when non-Sniper class presses ПКМ', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const gameStore = useGameStore();
    gameStore.localPlayerId = 'player1';
    gameStore.players = [
      { id: 'player1', name: 'Test', class: 'tank', x: 0, y: 0, angle: 0, hp: 200, maxHp: 200 },
    ];

    const wrapper = document.createElement('div');
    wrapper.className = 'game-canvas-wrapper';
    const canvas = makeCanvas();
    wrapper.appendChild(canvas);
    document.body.appendChild(wrapper);

    const { teardown } = useGameInput(mockSocket as never, canvas, { x: 0, y: 0 });

    fireMouse(canvas, 'mousedown', 2);

    expect(wrapper.style.transform).toBe('');

    teardown();
    document.body.removeChild(wrapper);
  });
});

// ---------------------------------------------------------------------------
// TC-8: Q ability — Sniper emits immediately
// ---------------------------------------------------------------------------

describe('TC-8: Q ability Sniper', () => {
  it('emits playerAbility({class: "sniper"}) immediately on Q press', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const gameStore = useGameStore();
    gameStore.localPlayerId = 'player1';
    gameStore.players = [
      { id: 'player1', name: 'Test', class: 'sniper', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
    ];
    gameStore.abilityCooldownActive = false;

    const canvas = makeCanvas();
    const { teardown } = useGameInput(mockSocket as never, canvas);

    fireKey('keydown', 'q');

    const abilityCalls = mockSocket.emit.mock.calls.filter(([e]) => e === 'playerAbility');
    expect(abilityCalls).toHaveLength(1);
    expect(abilityCalls[0][1]).toEqual({ class: 'sniper' });

    teardown();
  });

  it('does not emit playerAbility when cooldown is active', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const gameStore = useGameStore();
    gameStore.localPlayerId = 'player1';
    gameStore.players = [
      { id: 'player1', name: 'Test', class: 'sniper', x: 0, y: 0, angle: 0, hp: 100, maxHp: 100 },
    ];
    gameStore.abilityCooldownActive = true; // cooldown active

    const canvas = makeCanvas();
    const { teardown } = useGameInput(mockSocket as never, canvas);

    fireKey('keydown', 'q');

    const abilityCalls = mockSocket.emit.mock.calls.filter(([e]) => e === 'playerAbility');
    expect(abilityCalls).toHaveLength(0);

    teardown();
  });
});

// ---------------------------------------------------------------------------
// TC-9: Q ability — Tank charges for 1 second, then emits
// ---------------------------------------------------------------------------

describe('TC-9: Q ability Tank', () => {
  it('shows abilityCharging for 1s then emits playerAbility({class: "tank"})', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const gameStore = useGameStore();
    gameStore.localPlayerId = 'player1';
    gameStore.players = [
      { id: 'player1', name: 'Test', class: 'tank', x: 0, y: 0, angle: 0, hp: 200, maxHp: 200 },
    ];
    gameStore.abilityCooldownActive = false;

    const canvas = makeCanvas();
    const { teardown } = useGameInput(mockSocket as never, canvas);

    fireKey('keydown', 'q');

    // Immediately after Q press: charging = true, no emit yet.
    expect(gameStore.abilityCharging).toBe(true);
    expect(mockSocket.emit).not.toHaveBeenCalled();

    // Advance 999ms — still charging.
    vi.advanceTimersByTime(999);
    expect(gameStore.abilityCharging).toBe(true);
    const abilityCalls999 = mockSocket.emit.mock.calls.filter(([e]) => e === 'playerAbility');
    expect(abilityCalls999).toHaveLength(0);

    // Advance 1ms more (total 1000ms) — emit fires.
    vi.advanceTimersByTime(1);
    expect(gameStore.abilityCharging).toBe(false);

    const abilityCalls = mockSocket.emit.mock.calls.filter(([e]) => e === 'playerAbility');
    expect(abilityCalls).toHaveLength(1);
    expect(abilityCalls[0][1]).toEqual({ class: 'tank' });

    teardown();
  });
});

// ---------------------------------------------------------------------------
// TC-10: Q ability — Assault emits immediately
// ---------------------------------------------------------------------------

describe('TC-10: Q ability Assault', () => {
  it('emits playerAbility({class: "assault"}) immediately on Q press', async () => {
    vi.resetModules();
    const { useGameInput } = await import('../../composables/useGameInput');

    const gameStore = useGameStore();
    gameStore.localPlayerId = 'player1';
    gameStore.players = [
      {
        id: 'player1',
        name: 'Test',
        class: 'assault',
        x: 0,
        y: 0,
        angle: 0,
        hp: 120,
        maxHp: 120,
      },
    ];
    gameStore.abilityCooldownActive = false;

    const canvas = makeCanvas();
    const { teardown } = useGameInput(mockSocket as never, canvas);

    fireKey('keydown', 'q');

    const abilityCalls = mockSocket.emit.mock.calls.filter(([e]) => e === 'playerAbility');
    expect(abilityCalls).toHaveLength(1);
    expect(abilityCalls[0][1]).toEqual({ class: 'assault' });

    teardown();
  });
});
