// connectionHandler — обработчик жизненного цикла Socket.IO подключения
// SSOT: game-server.md §§ "Подключение игрока", "Отключение / disconnect" | Issue #32 (TASK-22)
//
// Потоки:
//   Подключение: extract JWT → check limit → create PlayerState → addPlayer
//                → emit gameState → broadcast playerSpawned → await playerJoin
//   playerJoin:  обновить класс/HP из ClassConfig → broadcast playerSpawned
//   disconnect:  clearTimeout(chargeTimeout) → removePlayer → timePlayed
//                → reportMatchResult (авторизованные) → broadcast playerLeft

import type { Socket, Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { GameState, MAX_PLAYERS } from "../game/GameState";
import { getSpawnPoint, WALLS } from "../game/MapConfig";
import { CLASS_CONFIG } from "../game/ClassConfig";
import { extractUserFromHandshake } from "../middleware/jwtVerify";
import { reportMatchResult } from "../services/authService";
import { inputHandler } from "./inputHandler";
import type { PlayerJoinPayload } from "@shared/game";
import type { PlayerState } from "../game/GameState";

// ---------------------------------------------------------------------------
// Extended PlayerState with server-only charge timeout (tank laser ability)
// ---------------------------------------------------------------------------

interface PlayerStateWithCharge extends PlayerState {
  chargeTimeout?: ReturnType<typeof setTimeout>;
}

// ---------------------------------------------------------------------------
// connectionHandler
// ---------------------------------------------------------------------------

/**
 * Регистрирует обработчики жизненного цикла Socket.IO для одного соединения.
 *
 * @param socket    - Socket.IO сокет подключившегося клиента
 * @param gameState - in-memory состояние матча
 * @param io        - Socket.IO сервер (для broadcast всем)
 */
export function connectionHandler(
  socket: Socket,
  gameState: GameState,
  io: Server,
): void {
  // -------------------------------------------------------------------------
  // 1. Проверить лимит игроков (REQ-27)
  // -------------------------------------------------------------------------

  if (gameState.getAllPlayers().length >= MAX_PLAYERS) {
    socket.emit("error", { code: "ROOM_FULL" });
    socket.disconnect();
    return;
  }

  // -------------------------------------------------------------------------
  // 2. Извлечь JWT / определить identifiers
  // -------------------------------------------------------------------------

  const authResult = extractUserFromHandshake(socket);
  const guestId = (socket.handshake.query["guestId"] as string | undefined) ?? randomUUID();

  // -------------------------------------------------------------------------
  // 3. Выбрать spawn-точку и создать PlayerState
  // -------------------------------------------------------------------------

  const { x, y } = getSpawnPoint(gameState.getAllPlayers());

  const playerState: PlayerStateWithCharge = {
    id: socket.id,
    userId: authResult?.userId,
    guestId,
    name: authResult?.username ?? "Guest",
    class: "",
    x,
    y,
    angle: 0,
    hp: 100,
    maxHp: 100,
    speed: 0, // set to class speed after playerJoin
    kills: 0,
    deaths: 0,
    alive: true,
    joinedAt: Date.now(),
    abilityCooldowns: {},
  };

  // -------------------------------------------------------------------------
  // 4. Добавить игрока и отправить снапшот состояния
  // -------------------------------------------------------------------------

  gameState.addPlayer(socket.id, playerState);

  socket.emit("gameState", {
    players: gameState.getAllPlayers(),
    walls: WALLS,
  });

  socket.broadcast.emit("playerSpawned", {
    playerId: socket.id,
    class: null,
    x,
    y,
    hp: 100,
  });

  // -------------------------------------------------------------------------
  // 5. Обработать выбор класса (playerJoin)
  // -------------------------------------------------------------------------

  socket.on("playerJoin", (payload: PlayerJoinPayload) => {
    const player = gameState.getPlayer(socket.id) as PlayerStateWithCharge | undefined;

    if (player === undefined) {
      return;
    }

    const classConfig = CLASS_CONFIG[payload.class];

    player.class = payload.class;
    player.name = payload.name;
    player.maxHp = classConfig.maxHp;
    player.hp = classConfig.maxHp;
    player.speed = classConfig.speed;

    io.emit("playerSpawned", {
      playerId: socket.id,
      class: payload.class,
      x: player.x,
      y: player.y,
      hp: player.hp,
    });
  });

  // -------------------------------------------------------------------------
  // 6. Зарегистрировать обработчики ввода (TASK-23)
  // -------------------------------------------------------------------------

  inputHandler(socket, gameState, io);

  // -------------------------------------------------------------------------
  // 7. Обработать отключение (disconnect)
  // -------------------------------------------------------------------------

  socket.on("disconnect", () => {
    const player = gameState.getPlayer(socket.id) as PlayerStateWithCharge | undefined;

    if (player === undefined) {
      return;
    }

    // Отмена зарядки лазера (танк Q-способность)
    if (player.chargeTimeout !== undefined) {
      clearTimeout(player.chargeTimeout);
    }

    gameState.removePlayer(socket.id);

    const timePlayed = Math.floor((Date.now() - player.joinedAt) / 1000);

    // Отправить результат матча только для авторизованных игроков
    if (player.userId !== null && player.userId !== undefined) {
      reportMatchResult(player.userId, player.kills, player.deaths, timePlayed);
    }

    socket.broadcast.emit("playerLeft", { playerId: socket.id });
  });
}
