// inputHandler — обработчик событий ввода игрока в матче
// SSOT: Design SVC-2 § 4, § 5, § 9 | Issue #37 (TASK-23)
//
// Обрабатываемые события:
//   playerMove    — обновить позицию, clamp по карте
//   playerShoot   — создать снаряд по параметрам класса
//   playerAbility — Q-способности: Снайпер (выстрел), Танк (лазер 1с), Штурмовик (dash)
//   playerRespawn — возродить игрока с новым классом и HP

import type { Socket, Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { GameState } from "../game/GameState";
import { CLASS_CONFIG, PLAYER_RADIUS } from "../game/ClassConfig";
import { MAP_WIDTH, MAP_HEIGHT, WALLS, getSpawnPoint } from "../game/MapConfig";
import { checkDashCollision } from "../game/PhysicsEngine";
import type { ProjectileWithSpeed } from "../game/PhysicsEngine";
import type {
  PlayerMovePayload,
  PlayerShootPayload,
  PlayerAbilityPayload,
  PlayerRespawnPayload,
  PlayerHitPayload,
  PlayerSpawnedPayload,
} from "@shared/game";
import type { PlayerState } from "../game/GameState";

// ---------------------------------------------------------------------------
// PlayerState с полем chargeTimeout (только на сервере, для танкового лазера)
// ---------------------------------------------------------------------------

interface PlayerStateWithCharge extends PlayerState {
  chargeTimeout?: ReturnType<typeof setTimeout> | null;
}

// ---------------------------------------------------------------------------
// hitScan — найти всех живых игроков на луче от origin по angle до стены
//
// Алгоритм: для каждого живого игрока (кроме аттакера) проверить расстояние
// от его центра до бесконечного луча. Луч обрывается у первой стены на пути.
//
// Возвращает список socket-id игроков, поражённых лазером.
// ---------------------------------------------------------------------------

function hitScan(
  gameState: GameState,
  attackerSocketId: string,
  originX: number,
  originY: number,
  angle: number,
): string[] {
  // Направляющий вектор луча
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);

  // Найти расстояние до первой стены (ray-cast AABB slab method)
  // maxT — максимальная дальность луча до первой стены на пути
  let maxT = Math.max(MAP_WIDTH, MAP_HEIGHT) * 2;

  for (const wall of WALLS) {
    // Slab method: параметры входа/выхода по каждой оси
    let txMin: number, txMax: number;
    if (dirX !== 0) {
      txMin = (wall.x - originX) / dirX;
      txMax = (wall.x + wall.width - originX) / dirX;
    } else {
      // Горизонтальный луч: если источник вне диапазона x стены — нет пересечения
      if (originX < wall.x || originX > wall.x + wall.width) {
        continue;
      }
      txMin = -Infinity;
      txMax = Infinity;
    }

    let tyMin: number, tyMax: number;
    if (dirY !== 0) {
      tyMin = (wall.y - originY) / dirY;
      tyMax = (wall.y + wall.height - originY) / dirY;
    } else {
      // Вертикальный луч: если источник вне диапазона y стены — нет пересечения
      if (originY < wall.y || originY > wall.y + wall.height) {
        continue;
      }
      tyMin = -Infinity;
      tyMax = Infinity;
    }

    const tEnter = Math.max(Math.min(txMin, txMax), Math.min(tyMin, tyMax));
    const tExit = Math.min(Math.max(txMin, txMax), Math.max(tyMin, tyMax));

    // Луч пересекает AABB если tEnter <= tExit && стена впереди луча (tEnter >= 0)
    if (tEnter <= tExit && tEnter >= 0 && tExit > 0 && tEnter < maxT) {
      maxT = tEnter;
    }
  }

  // Собрать игроков, чей центр ближе PLAYER_RADIUS до луча и до maxT по лучу
  const hits: string[] = [];

  for (const player of gameState.getAllPlayers()) {
    if (player.id === attackerSocketId || !player.alive) {
      continue;
    }

    // Проекция точки (player.x, player.y) на луч
    const dx = player.x - originX;
    const dy = player.y - originY;
    const t = dx * dirX + dy * dirY; // скалярный проект на направление

    if (t < 0 || t > maxT) {
      continue; // игрок за спиной или дальше стены
    }

    // Ближайшая точка луча к центру игрока
    const closestX = originX + dirX * t;
    const closestY = originY + dirY * t;

    const perpDx = player.x - closestX;
    const perpDy = player.y - closestY;
    const distSq = perpDx * perpDx + perpDy * perpDy;

    if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
      hits.push(player.id);
    }
  }

  return hits;
}

// ---------------------------------------------------------------------------
// inputHandler — регистрирует обработчики Socket.IO событий ввода
// ---------------------------------------------------------------------------

/**
 * Регистрирует обработчики ввода для одного подключения.
 *
 * @param socket    - Socket.IO сокет игрока
 * @param gameState - in-memory состояние матча
 * @param io        - Socket.IO сервер (для broadcast)
 */
export function inputHandler(
  socket: Socket,
  gameState: GameState,
  io: Server,
): void {
  // -------------------------------------------------------------------------
  // playerMove — обновить позицию и угол, clamp по карте
  // -------------------------------------------------------------------------

  socket.on("playerMove", (payload: PlayerMovePayload) => {
    const player = gameState.getPlayer(socket.id);

    if (player === undefined || !player.alive) {
      return;
    }

    player.x = Math.max(0, Math.min(MAP_WIDTH, payload.x));
    player.y = Math.max(0, Math.min(MAP_HEIGHT, payload.y));
    player.angle = payload.angle;
  });

  // -------------------------------------------------------------------------
  // playerShoot — создать снаряд с параметрами класса
  // -------------------------------------------------------------------------

  socket.on("playerShoot", (payload: PlayerShootPayload) => {
    const player = gameState.getPlayer(socket.id);

    if (player === undefined || !player.alive || !player.class) {
      return;
    }

    const classKey = player.class as keyof typeof CLASS_CONFIG;
    const config = CLASS_CONFIG[classKey];

    if (config === undefined) {
      return;
    }

    // Урон зависит от type: "sniper" — abilityDamage снайпера, иначе — базовый
    const isSniperShot = payload.type === "sniper";
    const damage = isSniperShot && classKey === "sniper"
      ? CLASS_CONFIG.sniper.abilityDamage
      : config.damage;

    const projectile: ProjectileWithSpeed = {
      id: randomUUID(),
      ownerId: socket.id,
      x: payload.x,
      y: payload.y,
      angle: payload.angle,
      type: payload.type,
      speed: config.projectileSpeed,
      damage,
    };

    gameState.addProjectile(projectile);
  });

  // -------------------------------------------------------------------------
  // playerAbility — Q-способности по классу
  // -------------------------------------------------------------------------

  socket.on("playerAbility", (payload: PlayerAbilityPayload) => {
    const player = gameState.getPlayer(socket.id) as PlayerStateWithCharge | undefined;

    if (player === undefined || !player.alive) {
      return;
    }

    // Проверить кулдаун (TC-28: повторный вызов при активном кулдауне игнорируется)
    const cooldownRemaining = player.abilityCooldowns["ability"] ?? 0;

    if (cooldownRemaining > 0) {
      return;
    }

    switch (payload.class) {
      // -----------------------------------------------------------------------
      // Снайпер: снайперский выстрел — damage 20, speed 56 (23.3)
      // -----------------------------------------------------------------------
      case "sniper": {
        const sniperProjectile: ProjectileWithSpeed = {
          id: randomUUID(),
          ownerId: socket.id,
          x: player.x,
          y: player.y,
          angle: player.angle,
          type: "sniper",
          speed: CLASS_CONFIG.sniper.projectileSpeed,
          damage: CLASS_CONFIG.sniper.abilityDamage,
        };

        gameState.addProjectile(sniperProjectile);
        player.abilityCooldowns["ability"] = CLASS_CONFIG.sniper.abilityCooldown;
        break;
      }

      // -----------------------------------------------------------------------
      // Танк: лазер — 1с зарядка, hitScan ray-cast, урон × laserMultiplier (23.4)
      // -----------------------------------------------------------------------
      case "tank": {
        const chargeTime = CLASS_CONFIG.tank.chargeTime;

        player.chargeTimeout = setTimeout(() => {
          const currentPlayer = gameState.getPlayer(socket.id) as PlayerStateWithCharge | undefined;

          if (currentPlayer === undefined || !currentPlayer.alive) {
            return;
          }

          // Ray-cast от позиции Танка по направлению взгляда
          const hitIds = hitScan(
            gameState,
            socket.id,
            currentPlayer.x,
            currentPlayer.y,
            currentPlayer.angle,
          );

          const laserDamage =
            CLASS_CONFIG.tank.damage * CLASS_CONFIG.tank.laserMultiplier;

          for (const victimId of hitIds) {
            const victim = gameState.getPlayer(victimId);

            if (victim === undefined || !victim.alive) {
              continue;
            }

            victim.hp = Math.max(0, victim.hp - laserDamage);

            const hitPayload: PlayerHitPayload = {
              victimId,
              damage: laserDamage,
              newHp: victim.hp,
              attackerId: socket.id,
            };
            io.emit("playerHit", hitPayload);
          }

          currentPlayer.abilityCooldowns["ability"] = CLASS_CONFIG.tank.abilityCooldown;
          currentPlayer.chargeTimeout = null;
        }, chargeTime);

        break;
      }

      // -----------------------------------------------------------------------
      // Штурмовик: dash 150px по направлению взгляда + коллизия со стенами (23.5)
      // -----------------------------------------------------------------------
      case "assault": {
        const dashDistance = CLASS_CONFIG.assault.dashDistance;

        const toPos = {
          x: player.x + Math.cos(player.angle) * dashDistance,
          y: player.y + Math.sin(player.angle) * dashDistance,
        };

        const safePos = checkDashCollision(
          { x: player.x, y: player.y },
          toPos,
          WALLS,
        );

        player.x = safePos.x;
        player.y = safePos.y;
        player.abilityCooldowns["ability"] = CLASS_CONFIG.assault.abilityCooldown;
        break;
      }

      default:
        break;
    }
  });

  // -------------------------------------------------------------------------
  // playerRespawn — возродить игрока (alive=false → alive=true) (23.6)
  // -------------------------------------------------------------------------

  socket.on("playerRespawn", (payload: PlayerRespawnPayload) => {
    const player = gameState.getPlayer(socket.id);

    if (player === undefined || player.alive) {
      return; // уже живой — игнорировать
    }

    const classKey = payload.class;
    const config = CLASS_CONFIG[classKey];

    if (config === undefined) {
      return;
    }

    const { x, y } = getSpawnPoint(gameState.getAllPlayers());

    player.class = classKey;
    player.maxHp = config.maxHp;
    player.hp = config.maxHp;
    player.speed = config.speed;
    player.x = x;
    player.y = y;
    player.alive = true;

    const spawnedPayload: PlayerSpawnedPayload = {
      playerId: socket.id,
      class: classKey,
      x,
      y,
      hp: config.maxHp,
    };
    io.emit("playerSpawned", spawnedPayload);
  });
}
