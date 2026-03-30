import type { Socket } from 'socket.io-client';
import { useGameStore } from '../stores/gameStore';
import type {
  PlayerMovePayload,
  PlayerShootPayload,
  PlayerAbilityPayload,
} from '@shared/game';

/** Width of the game viewport in pixels (matches GameCanvas). */
const VIEWPORT_W = 800;
/** Height of the game viewport in pixels (matches GameCanvas). */
const VIEWPORT_H = 600;

/** Throttle interval for playerMove events (50ms = 20 events/sec). */
const MOVE_THROTTLE_MS = 50;

/** Sniper ПКМ zoom factor applied via CSS transform. */
const SNIPER_ZOOM = 1.6;

/** Tank ability charge duration in milliseconds (TC-9). */
const TANK_CHARGE_MS = 1000;

/**
 * Current mouse position relative to the game canvas.
 * Updated by mousemove listener attached to the canvas element.
 */
const mouse = { x: VIEWPORT_W / 2, y: VIEWPORT_H / 2 };

/** Whether the ПКМ (right mouse button) is currently held down. */
let rightMouseHeld = false;

/** Timer handle for the throttled playerMove interval. */
let moveIntervalId: ReturnType<typeof setInterval> | null = null;

/** Whether any movement keys (WASD) are currently pressed. */
const keysHeld = { w: false, a: false, s: false, d: false };

/**
 * Current player position (in world coordinates).
 * Seeded from gameStore.localPlayer; updated optimistically on move.
 */
let playerX = 0;
let playerY = 0;

/** Tank charge timer handle (set during 1-second charge phase). */
let tankChargeTimer: ReturnType<typeof setTimeout> | null = null;

/** Whether a tank charge is currently in progress. */
let tankCharging = false;

/**
 * Whether the composable has been set up (prevent duplicate listeners).
 */
let isSetup = false;

/** Reference to the canvas element used for mousemove tracking. */
let canvasEl: HTMLElement | null = null;

/** Reference to the socket used for emitting events. */
let activeSocket: Socket | null = null;

/**
 * Whether the viewport is currently zoomed (Sniper ПКМ hold).
 * Exposed for HUD / ability indicator.
 */
export let sniperZoomActive = false;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Compute the angle (radians) from the center of the viewport to the
 * current mouse position.  Used for playerMove and playerShoot payloads.
 */
function computeAngle(): number {
  return Math.atan2(mouse.y - VIEWPORT_H / 2, mouse.x - VIEWPORT_W / 2);
}

/**
 * Apply or remove Sniper zoom on the game canvas wrapper.
 * Uses CSS transform so all rendering layers scale together.
 */
function applyZoom(active: boolean): void {
  sniperZoomActive = active;
  const wrapper = canvasEl?.closest<HTMLElement>('.game-canvas-wrapper');
  if (!wrapper) return;
  wrapper.style.transform = active ? `scale(${SNIPER_ZOOM})` : '';
  wrapper.style.transformOrigin = 'center center';
}

// ---------------------------------------------------------------------------
// Throttled playerMove
// ---------------------------------------------------------------------------

/**
 * Called on each throttle tick (every 50ms).
 * Emits playerMove only when at least one movement key is held, so the
 * server is not flooded with events when the player is standing still.
 */
function onMoveTick(socket: Socket): void {
  const anyHeld = keysHeld.w || keysHeld.a || keysHeld.s || keysHeld.d;
  if (!anyHeld) return;

  // Advance position by a fixed step per tick; actual validation is
  // server-authoritative — this is a best-effort client estimate.
  const STEP = 5;
  if (keysHeld.w) playerY -= STEP;
  if (keysHeld.s) playerY += STEP;
  if (keysHeld.a) playerX -= STEP;
  if (keysHeld.d) playerX += STEP;

  const payload: PlayerMovePayload = {
    x: playerX,
    y: playerY,
    angle: computeAngle(),
  };
  socket.emit('playerMove', payload);
}

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

function handleKeyDown(socket: Socket, event: KeyboardEvent): void {
  switch (event.key.toLowerCase()) {
    case 'w':
      keysHeld.w = true;
      break;
    case 'a':
      keysHeld.a = true;
      break;
    case 's':
      keysHeld.s = true;
      break;
    case 'd':
      keysHeld.d = true;
      break;
    case 'q':
      handleAbility(socket);
      break;
  }
}

function handleKeyUp(event: KeyboardEvent): void {
  switch (event.key.toLowerCase()) {
    case 'w':
      keysHeld.w = false;
      break;
    case 'a':
      keysHeld.a = false;
      break;
    case 's':
      keysHeld.s = false;
      break;
    case 'd':
      keysHeld.d = false;
      break;
  }
}

function handleMouseMove(event: MouseEvent): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  mouse.x = event.clientX - rect.left;
  mouse.y = event.clientY - rect.top;

  // Update angle for next move tick — no emit here (throttled separately).
}

function handleMouseDown(socket: Socket, event: MouseEvent): void {
  if (event.button === 0) {
    // Left click — shoot
    const payload: PlayerShootPayload = {
      x: playerX,
      y: playerY,
      angle: computeAngle(),
      type: 'normal',
    };
    socket.emit('playerShoot', payload);
  } else if (event.button === 2) {
    // Right click — Sniper zoom
    const gameStore = useGameStore();
    const localId = gameStore.localPlayerId;
    const local = gameStore.players.find((p) => p.id === localId);
    if (local?.class === 'sniper') {
      rightMouseHeld = true;
      applyZoom(true);
    }
  }
}

function handleMouseUp(event: MouseEvent): void {
  if (event.button === 2 && rightMouseHeld) {
    rightMouseHeld = false;
    applyZoom(false);
  }
}

function handleContextMenu(event: Event): void {
  // Prevent the browser context menu from appearing on ПКМ.
  event.preventDefault();
}

// ---------------------------------------------------------------------------
// Q-ability
// ---------------------------------------------------------------------------

/**
 * Handle Q key press: emit playerAbility for the local player's class.
 * Checks cooldown before emitting (Флаг: кулдауны на клиенте дублируют
 * серверные — расхождение = CONFLICT).
 */
function handleAbility(socket: Socket): void {
  const gameStore = useGameStore();
  const localId = gameStore.localPlayerId;
  const local = gameStore.players.find((p) => p.id === localId);
  if (!local) return;

  const playerClass = local.class as 'sniper' | 'tank' | 'assault';

  // Check cooldown from store (TC-8: no emit when cooldown active).
  if (gameStore.abilityCooldownActive) return;

  if (playerClass === 'tank') {
    // TC-9: show charge indicator for 1 second, then emit.
    if (tankCharging) return;
    tankCharging = true;
    gameStore.abilityCharging = true;

    tankChargeTimer = setTimeout(() => {
      tankCharging = false;
      gameStore.abilityCharging = false;

      const payload: PlayerAbilityPayload = { class: 'tank' };
      socket.emit('playerAbility', payload);
      gameStore.triggerAbilityCooldown();
    }, TANK_CHARGE_MS);
  } else {
    // Sniper (TC-8) and Assault (TC-10): emit immediately.
    const payload: PlayerAbilityPayload = { class: playerClass };
    socket.emit('playerAbility', payload);
    gameStore.triggerAbilityCooldown();
  }
}

// ---------------------------------------------------------------------------
// Public composable
// ---------------------------------------------------------------------------

/**
 * Set up game input listeners on the given canvas element.
 *
 * - WASD keydown/keyup on `window` (throttled to 20/sec for playerMove)
 * - Q keydown → ability (per-class logic, respects cooldown from gameStore)
 * - mousemove on canvas → angle tracking
 * - ЛКМ mousedown → playerShoot({type: "normal"})
 * - ПКМ mousedown/up (Sniper) → viewport zoom ×1.6 via CSS transform
 *
 * Call `teardown()` when the canvas unmounts to remove all listeners.
 *
 * @param socket - Active Socket.IO socket for emitting events.
 * @param canvas - The game canvas element for mouse events.
 * @param initialPos - Starting world coordinates for the local player.
 */
export function useGameInput(
  socket: Socket,
  canvas: HTMLElement,
  initialPos: { x: number; y: number } = { x: 0, y: 0 },
) {
  if (isSetup) teardown();

  activeSocket = socket;
  canvasEl = canvas;
  playerX = initialPos.x;
  playerY = initialPos.y;

  // Reset key state on fresh setup.
  keysHeld.w = keysHeld.a = keysHeld.s = keysHeld.d = false;

  // Keyboard listeners on window (WASD + Q).
  const onKeyDown = (e: KeyboardEvent) => handleKeyDown(socket, e);
  const onKeyUp = (e: KeyboardEvent) => handleKeyUp(e);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Mouse listeners on the canvas.
  const onMouseMove = (e: MouseEvent) => handleMouseMove(e);
  const onMouseDown = (e: MouseEvent) => handleMouseDown(socket, e);
  const onMouseUp = (e: MouseEvent) => handleMouseUp(e);
  const onContextMenu = (e: Event) => handleContextMenu(e);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  // Throttled move tick: emit playerMove at most once per 50ms.
  moveIntervalId = setInterval(() => onMoveTick(socket), MOVE_THROTTLE_MS);

  isSetup = true;

  function teardown(): void {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mousedown', onMouseDown);
    canvas.removeEventListener('mouseup', onMouseUp);
    canvas.removeEventListener('contextmenu', onContextMenu);

    if (moveIntervalId !== null) {
      clearInterval(moveIntervalId);
      moveIntervalId = null;
    }
    if (tankChargeTimer !== null) {
      clearTimeout(tankChargeTimer);
      tankChargeTimer = null;
    }
    tankCharging = false;
    isSetup = false;
    activeSocket = null;
    canvasEl = null;
    applyZoom(false);
  }

  return { teardown };
}

export { mouse as _mousePosForTest, keysHeld as _keysHeldForTest };
