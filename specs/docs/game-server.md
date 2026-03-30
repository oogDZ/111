---
description: game-server — авторитетный сервер реалтайм-игры на Node.js/Socket.IO с tick loop, валидацией коллизий и управлением игровым состоянием.
standard: specs/.instructions/docs/service/standard-service.md
criticality: critical-high
---

# game-server

## Назначение

game-server — авторитетный сервер реалтайм-игры. Поддерживает каноническое игровое состояние глобального матча, выполняет tick loop с фиксированным интервалом (20 tps = 50ms), осуществляет серверную валидацию коллизий снарядов (снаряд × стена, снаряд × хитбокс игрока), авторитетное начисление урона и фиксацию смертей. Основные потребители: game-client (Socket.IO, получает тики и события), auth (HTTP/REST, получает результаты матча). Взаимодействие с клиентами — через Socket.IO WebSocket; с auth — через HTTP REST (внутренний endpoint POST /internal/match-result).

**Обоснование критичности:** Уровень `critical-high` — при недоступности game-server игра полностью недоступна: ни один игрок не может подключиться и играть. Весь игровой процесс (движение, стрельба, коллизии, leaderboard) обрабатывается исключительно на сервере. Обходных путей нет — game-client без game-server не функционирует.

## API контракты

Сервис предоставляет два типа интерфейсов: Socket.IO (WebSocket) для реалтайм-взаимодействия с game-client и HTTP endpoint для внутренних запросов от самого сервиса к auth. Полный контракт Socket.IO событий — в INT-1 (`specs/analysis/0002-multiplayer-2d-shooter/design.md#int-1`). Все Socket.IO события следуют конвенциям из [conventions.md](../.system/conventions.md).

### Socket.IO /socket.io (publisher+subscriber)

Реалтайм-канал между game-server и game-client: приём событий от клиентов и broadcast обновлений состояния.

- **Auth:** JWT из httpOnly cookie (handshake); гостевой режим — без JWT
- **Паттерн:** async | **Протокол:** WebSocket/JSON (Socket.IO v4)

**Подключение:** `ws://host/socket.io` (cookie: `token=<JWT>` или без cookie для гостя)

**Client → Server (принимаемые события):**

| Событие | Payload | Описание |
|---------|---------|----------|
| `playerJoin` | `{class: "sniper"\|"tank"\|"assault", name: string}` | Выбор класса при входе в матч |
| `playerMove` | `{x: number, y: number, angle: number}` | Обновление позиции (throttle ~20/сек) |
| `playerShoot` | `{x: number, y: number, angle: number, type: "normal"\|"sniper"}` | Выстрел |
| `playerAbility` | `{class: "sniper"\|"tank"\|"assault"}` | Использование Q-способности |
| `playerRespawn` | `{class: "sniper"\|"tank"\|"assault"}` | Выбор класса при респауне |

**Server → Client (публикуемые события):**

| Событие | Когда | Payload |
|---------|-------|---------|
| `gameState` | При подключении нового клиента | `{players: Player[], walls: Wall[]}` |
| `gameStateDelta` | Каждые 50ms (20 tps), broadcast | `{players: PlayerDelta[], projectiles: Projectile[], leaderboard: LeaderboardEntry[]}` |
| `playerHit` | При попадании снаряда, broadcast | `{victimId: string, damage: number, newHp: number, attackerId: string}` |
| `playerDied` | При смерти игрока, broadcast | `{victimId: string, killerId: string}` |
| `playerSpawned` | При появлении/респауне, broadcast | `{playerId: string, class: string, x: number, y: number, hp: number}` |
| `playerLeft` | При отключении игрока, broadcast | `{playerId: string}` |

**Типы:**
```typescript
interface Player { id: string; name: string; class: string; x: number; y: number; angle: number; hp: number; maxHp: number; }
interface PlayerDelta { id: string; x?: number; y?: number; angle?: number; hp?: number; }
interface Projectile { id: string; ownerId: string; x: number; y: number; angle: number; type: string; }
interface LeaderboardEntry { id: string; name: string; kills: number; }
interface Wall { x: number; y: number; width: number; height: number; }
```

---

### POST /internal/match-result

Внутренний endpoint — получение финального отчёта о сессии игрока. Вызывается самим game-server при отправке к auth (через authService.ts). Endpoint принадлежит auth-сервису; game-server является клиентом.

- **Auth:** `X-Internal-Secret: <INTERNAL_SECRET>` (shared secret из переменной окружения)
- **Паттерн:** sync | **Протокол:** REST/JSON

**Request:**
```json
{
  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "kills": 5,
  "deaths": 2,
  "timePlayed": 300
}
```

**Response 200:**
```json
{ "success": true }
```

**Errors:**
- 401 `{"error": {"code": "UNAUTHORIZED", "message": "Invalid internal secret"}}`
- 404 `{"error": {"code": "NOT_FOUND", "message": "User not found"}}`

## Data Model

*Сервис stateless — не использует хранилища данных. game-server хранит игровое состояние только в оперативной памяти Node.js процесса; персистентности нет.*

## Потоки

Запросы (события) принимаются через Socket.IO в `handlers/` (connectionHandler, inputHandler), передаются в `game/GameState.ts` для обновления состояния, физика обрабатывается в `game/PhysicsEngine.ts`. Tick loop в `game/TickLoop.ts` с интервалом 50ms формирует `gameStateDelta` и выполняет broadcast. Для добавления нового типа события — добавить обработчик в `inputHandler.ts` и логику в `GameState.ts`; для нового типа снаряда/способности — расширить `ClassConfig.ts` и `PhysicsEngine.ts`.

### Tick loop (20 tps)

```
1. TickLoop: setInterval 50ms срабатывает
2. TickLoop → GameState: применить накопленные события движения игроков → обновить позиции
3. TickLoop → GameState: переместить активные снаряды: позиция += скорость × dt
4. TickLoop → PhysicsEngine: проверить коллизии снаряд × стена (AABB)
5. TickLoop → PhysicsEngine: проверить коллизии снаряд × хитбокс игрока (circle)
6. PhysicsEngine → GameState: применить урон при попадании → обновить HP
7. GameState: если HP ≤ 0 → фиксировать смерть, начислить kill убийце, обновить leaderboard
8. TickLoop → GameState: проверить и обновить кулдауны способностей
9. TickLoop → Socket.IO: сформировать gameStateDelta → broadcast всем подключённым клиентам
10. Socket.IO → game-client: gameStateDelta / playerHit / playerDied (если есть)
```

### Подключение игрока

```
1. game-client → Socket.IO: connect (cookie: token=JWT или гость)
2. connectionHandler → jwtVerify.ts: извлечь JWT из cookie → верифицировать подпись
3. connectionHandler → GameState: создать PlayerState (guestId или userId, имя, начальная позиция)
4. connectionHandler → game-client: отправить gameState (полный снимок текущего состояния)
5. connectionHandler → Socket.IO: broadcast playerSpawned всем остальным
6. connectionHandler: ожидать playerJoin с выбором класса
7. inputHandler → GameState: применить характеристики выбранного класса из ClassConfig
```

### Отключение / disconnect

```
1. Socket.IO: событие disconnect
2. connectionHandler → GameState: удалить PlayerState игрока из gameState
3. connectionHandler: рассчитать time_played для игрока
4. connectionHandler: если игрок авторизован (userId существует)
5. connectionHandler → authService.ts: POST /internal/match-result {userId, kills, deaths, timePlayed}
6. connectionHandler → Socket.IO: broadcast playerLeft({playerId}) всем остальным
```

### Лазер Танка (Q-способность)

```
1. game-client → inputHandler: playerAbility({class: "tank"})
2. inputHandler → GameState: начало зарядки 1 секунда для данного игрока
3. GameState: через 1с — ray-cast от позиции Танка по направлению взгляда до первой стены
4. PhysicsEngine: определить всех игроков на луче (hitScan)
5. GameState: применить урон каждому задетому игроку → обновить HP → при HP ≤ 0 фиксировать смерть
6. Socket.IO: broadcast playerHit для каждого задетого; broadcast playerDied при смертях
7. GameState: установить кулдаун 5 секунд для Танка
```

## Code Map

### Tech Stack

| Технология | Версия | Назначение | Стандарт |
|-----------|--------|-----------|---------|
| Node.js | 20 LTS | Server runtime | — |
| TypeScript | 5 | Типизация | — |
| Socket.IO server | 4 | WebSocket-сервер, управление подключениями | — |
| tsx / ts-node | — | Запуск TypeScript в development | — |

### Пакеты

Код организован по слоям: `game/` — игровая логика и состояние, `handlers/` — обработка Socket.IO событий, `services/` — внешние HTTP-вызовы, `middleware/` — верификация JWT.

| Пакет | Назначение | Ключевые модули |
|-------|-----------|----------------|
| `game-server/game` | Игровая логика: состояние, физика, конфиг | `GameState.ts`, `TickLoop.ts`, `PhysicsEngine.ts`, `ClassConfig.ts`, `MapConfig.ts` |
| `game-server/handlers` | Обработка Socket.IO событий | `connectionHandler.ts`, `inputHandler.ts` |
| `game-server/services` | HTTP-клиенты внешних сервисов | `authService.ts` |
| `game-server/middleware` | Верификация JWT | `jwtVerify.ts` |
| `game-server/types` | Shared-типы игровых событий | `game.ts` |

### Точки входа

- Socket.IO + HTTP: `src/game-server/index.ts` — точка входа: HTTP-сервер + Socket.IO attach

### Внутренние зависимости

```
handlers/connectionHandler → game/GameState + middleware/jwtVerify + services/authService
handlers/inputHandler → game/GameState + game/PhysicsEngine + game/ClassConfig
game/TickLoop → game/GameState + game/PhysicsEngine
game/PhysicsEngine → game/MapConfig + game/ClassConfig
services/authService → (HTTP) auth /internal/match-result
```

**Как добавить новый функционал:**
- Новый тип Socket.IO события от клиента → добавить обработчик в `handlers/inputHandler.ts`, логику в `game/GameState.ts`
- Новый класс игрока → добавить конфигурацию в `game/ClassConfig.ts`, обработать способность в `handlers/inputHandler.ts` и `game/PhysicsEngine.ts`
- Новое поле в gameStateDelta → изменить `game/GameState.ts` (сборка дельты) + обновить типы в `types/game.ts` (CONFLICT — затрагивает контракт с game-client)

### Makefile таргеты

| Таргет | Команда | Описание |
|--------|---------|----------|
| test | `make test-game-server` | Unit + integration тесты сервиса |
| lint | `make lint-game-server` | Линтинг кода сервиса |
| build | `make build-game-server` | Сборка Docker-образа |

## Зависимости

game-server зависит от auth-сервиса (исходящий HTTP-вызов при disconnect авторизованного игрока) и от shared-типов game-client (TypeScript path alias). game-client является потребителем game-server через Socket.IO (не зависимостью самого сервера). При недоступности auth — матч продолжается, статистика не записывается (деградация).

### auth — запись результатов матча

game-server вызывает `POST /internal/match-result` в auth при отключении авторизованного игрока. Вызов выполняется через `services/authService.ts` с заголовком `X-Internal-Secret`. При недоступности auth — retry до 3 раз с exponential backoff (1s, 2s, 4s); после исчерпания всех попыток — логировать ошибку, запрос теряется (статистика за сессию не сохраняется), игровой процесс не прерывается.
Паттерн: **Conformist** (game-server полностью следует контракту auth-сервиса).
См. [POST /internal/match-result](auth.md#post-internalmatch-result).

### shared/game-client/types/ — типы игровых событий

game-server использует `src/game-client/types/game.ts` (или `@shared/game` TypeScript path alias) для типизации Socket.IO событий. Типы переиспользуются совместно с game-client — изменение типов затрагивает оба сервиса.
Роль: consumer. Владелец: game-client. Интерфейс: [conventions.md](../.system/conventions.md).

## Доменная модель

game-server реализует домен реалтайм-матча. Основная бизнес-сущность — `Match` (глобальный матч), содержащий коллекцию игроков (`PlayerState`), снарядов (`Projectile`) и статических препятствий (`Wall`). Жизненный цикл матча: running (всегда активен, один глобальный экземпляр на сервер).

### Агрегаты

| Агрегат | Описание |
|---------|----------|
| `Match` | Глобальный матч: один экземпляр на сервер, содержит все `PlayerState`, снаряды, leaderboard, Map. Жизненный цикл: running (от старта сервера до остановки). |
| `PlayerState` | Состояние игрока в матче: `playerId`, `userId?`, `guestId?`, `class`, `x`, `y`, `angle`, `hp`, `maxHp`, `speed`, `kills`, `deaths`, `joinedAt`, `abilityCooldowns`. Жизненный цикл: connected → alive → dead → respawned → disconnected. |
| `Projectile` | Снаряд: `id`, `ownerId`, `x`, `y`, `angle`, `speed`, `damage`, `type`. Жизненный цикл: created → flying → destroyed (при попадании в стену или игрока). |
| `Wall` | Статическое препятствие: `x`, `y`, `width`, `height`. Неизменный объект, задаётся в MapConfig. |

### Инварианты

- HP игрока не может опуститься ниже 0 (минимальное значение — 0, состояние dead)
- Максимальное число одновременных игроков — 20 (REQ-27)
- Урон начисляется только сервером (авторитетная модель, REQ-8) — клиент не может самостоятельно уменьшить HP
- Кулдауны отсчитываются только на сервере — клиентские кулдауны являются только визуальными подсказками
- match-result отправляется в auth только для авторизованных игроков (userId присутствует)

### Доменные события

| Событие | Описание |
|---------|----------|
| `PlayerKilled` | Внутреннее: `{victimId, killerId, timestamp}` → триггер обновления leaderboard и kill/death статистики игроков |
| `MatchResultRecorded` | Внешнее (к auth): `{userId, kills, deaths, timePlayed}` — отправляется при disconnect авторизованного игрока |

## Границы автономии LLM

- **Свободно:** MapConfig (координаты стен, spawn-точки) — геймдизайн, итеративно; ClassConfig (HP, скорость, урон, кулдауны) — баланс, итеративно; верификация JWT без запроса к auth (stateless: только проверка подписи)
- **Флаг:** Формат gameStateDelta (поля дельты) — изменение нарушает контракт с game-client (INT-1); tick rate (20 tps) — изменение влияет на latency и нагрузку; алгоритм коллизий (PhysicsEngine) — расхождение с клиентом = визуальные артефакты
- **CONFLICT:** Засчитывание урона без серверной валидации — нарушение REQ-8 (авторитетная модель); хранение игрового состояния в БД (не in-memory) — не предусмотрено архитектурой; отправка match-result напрямую в БД auth — связь только через HTTP API (INT-3)

## Planned Changes

<!-- chain: 0002-multiplayer-2d-shooter -->
- **[analysis/0002-multiplayer-2d-shooter](../analysis/0002-multiplayer-2d-shooter/)**
  Из Design 0002: создание нового сервиса game-server — авторитетный сервер реалтайм-игры. ADDED: все секции §§ 1-8 (Назначение, API контракты Socket.IO, Data Model in-memory, Потоки tick loop/connect/disconnect/лазер, Code Map Node.js/TypeScript/Socket.IO, Зависимости auth+shared, Доменная модель Match/PlayerState/Projectile, Границы автономии LLM).
<!-- /chain: 0002-multiplayer-2d-shooter -->

## Changelog

- **Создание сервиса** | DONE 2026-03-30 — первоначальная документация.
