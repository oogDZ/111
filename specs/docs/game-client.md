---
description: game-client — браузерный Vue 3 клиент многопользовательского 2D top-down шутера с реалтайм мультиплеером.
standard: specs/.instructions/docs/service/standard-service.md
criticality: critical-high
---

# game-client

## Назначение

game-client — новый сервис, реализующий весь браузерный клиент игры. Зона ответственности: рендеринг игрового состояния (позиции игроков, снаряды, стены, HP-бары) через трёхслойную систему (Canvas behind + SVG + Canvas front), обработка пользовательского ввода (WASD движение, ЛКМ стрельба, ПКМ прицеливание Снайпера, Q способность, Fullscreen), клиентский ray-casting для fog of war, интерполяция позиций между тиками сервера, UI экранов (выбор класса, смерть/респаун, HUD с leaderboard), форм авторизации и регистрации. Получает игровое состояние от game-server через Socket.IO и отправляет события действий игрока; взаимодействует с auth-сервисом через REST API.

**Обоснование критичности:** game-client — единственная точка взаимодействия игрока с игрой. При недоступности клиента игроки не могут открыть страницу игры и начать играть; revenue и вся пользовательская ценность продукта недоступны. Обходных путей нет.

## API контракты

game-client является потребителем API: подключается к game-server через Socket.IO (WebSocket) и вызывает REST API auth-сервиса. Все REST-запросы следуют конвенциям из [conventions.md](../.system/conventions.md).

### Socket.IO (game-client → game-server) — INT-1

game-client устанавливает Socket.IO соединение с game-server. JWT из httpOnly cookie передаётся автоматически при handshake (cookie-based transport). Если JWT отсутствует — соединение устанавливается с гостевым режимом.

- **Auth:** JWT в httpOnly cookie (опционально — гостевой режим без JWT)
- **Паттерн:** async | **Протокол:** Socket.IO v4 / WebSocket

**Клиент → Сервер (отправляемые события):**

| Событие | Payload | Описание |
|---------|---------|----------|
| `playerJoin` | `{class: "sniper"\|"tank"\|"assault", name: string}` | Выбор класса при входе в матч |
| `playerMove` | `{x: number, y: number, angle: number}` | Обновление позиции (отправляется с throttle ~20/сек) |
| `playerShoot` | `{x: number, y: number, angle: number, type: "normal"\|"sniper"}` | Выстрел |
| `playerAbility` | `{class: "sniper"\|"tank"\|"assault"}` | Использование Q-способности |
| `playerRespawn` | `{class: "sniper"\|"tank"\|"assault"}` | Выбор класса при респауне |

**Сервер → Клиент (получаемые события):**

| Событие | Payload | Описание |
|---------|---------|----------|
| `gameState` | `{players: Player[], walls: Wall[]}` | Полный снимок при подключении |
| `gameStateDelta` | `{players: PlayerDelta[], projectiles: Projectile[], leaderboard: LeaderboardEntry[]}` | Дельта каждые 50ms (20 tps), broadcast всем |
| `playerHit` | `{victimId: string, damage: number, newHp: number, attackerId: string}` | Подтверждение попадания, broadcast |
| `playerDied` | `{victimId: string, killerId: string}` | Смерть игрока, broadcast |
| `playerSpawned` | `{playerId: string, class: string, x: number, y: number, hp: number}` | Появление/респаун, broadcast |
| `playerLeft` | `{playerId: string}` | Отключение игрока, broadcast |

---

### POST /api/v1/auth/register

Регистрация нового пользователя.

- **Auth:** нет (публичный)
- **Паттерн:** sync | **Протокол:** REST/JSON

**Request:**
```json
{ "username": "player1", "password": "secret123" }
```

**Response 201:**
```json
{ "id": "550e8400-e29b-41d4-a716-446655440000", "username": "player1" }
```

**Errors:** 409 `CONFLICT` (username занят), 422 `VALIDATION_ERROR` (невалидные данные)

---

### POST /api/v1/auth/login

Вход по логину/паролю, установка JWT в httpOnly cookie.

- **Auth:** нет (публичный)
- **Паттерн:** sync | **Протокол:** REST/JSON

**Request:**
```json
{ "username": "player1", "password": "secret123" }
```

**Response 200:**
```json
{ "id": "550e8400-e29b-41d4-a716-446655440000", "username": "player1" }
```

**Errors:** 401 `UNAUTHORIZED` (неверные credentials), 429 `RATE_LIMITED` (превышен лимит попыток)

---

### POST /api/v1/auth/logout

Выход — очистка JWT cookie.

- **Auth:** опционально (очищает cookie независимо от наличия JWT)
- **Паттерн:** sync | **Протокол:** REST/JSON

**Response 200:**
```json
{ "success": true }
```

**Errors:** нет (идемпотентный)

---

### GET /api/v1/auth/me

Получение профиля и статистики текущего пользователя.

- **Auth:** JWT в cookie (обязателен)
- **Паттерн:** sync | **Протокол:** REST/JSON

**Response 200:**
```json
{ "id": "550e8400-e29b-41d4-a716-446655440000", "username": "player1", "stats": {"kills": 0, "deaths": 0, "timePlayed": 0} }
```

**Errors:** 401 `UNAUTHORIZED` (нет или невалидный JWT)

## Data Model

*Data Model не применима — game-client является браузерным клиентом и не хранит данные на сервере; состояние сессии хранится в памяти Vue-приложения (Pinia store).*

## Потоки

game-client обрабатывает пользовательский ввод через composables (useGameInput.ts) и получает игровое состояние через Socket.IO (useSocket.ts), сохраняя его в Pinia stores. requestAnimationFrame loop в useRenderer.ts реализует игровой цикл. Для добавления нового UI-экрана — создать компонент в `components/ui/`, подключить в App.vue. Для нового Socket.IO события — добавить подписку в useSocket.ts и обработчик в gameStore.ts.

### Гостевой вход и начало игры

```
1. Браузер → App.vue: открытие страницы — Vue-приложение инициализируется, генерируется анонимный guestId (UUID, crypto.randomUUID), сохраняется в sessionStorage
2. App.vue → AuthScreen.vue: отображение экрана выбора — «Войти», «Зарегистрироваться», «Играть как гость»
3. Игрок → AuthScreen.vue: нажатие «Играть как гость» — authStore обновляет статус гостя
4. useSocket.ts → game-server: Socket.IO connect с guestId (без JWT cookie)
5. game-server → useSocket.ts: событие gameState {players, walls} — gameStore обновляет состояние
6. App.vue → ClassSelectScreen.vue: переход к экрану выбора класса
7. Игрок → ClassSelectScreen.vue: выбор класса → playerJoin({class, name}) отправлен — начинается рендеринг
```

### Игровой цикл (рендеринг)

```
1. useRenderer.ts: requestAnimationFrame loop запущен (цель 60 fps)
2. useSocket.ts → gameStore: получение gameStateDelta — обновление локального состояния
3. useRenderer.ts → gameStore: интерполяция позиций игроков между тиками (client-side prediction)
4. useFogOfWar.ts: ray-casting от позиции игрока до вершин стен → вычисление полигона видимости (FogPolygon)
5. CanvasBehind.vue: рендеринг трейлов снарядов (Canvas behind, z:0)
6. SvgLayer.vue: рендеринг игроков, стен, снарядов, HP-баров (SVG, z:1)
7. CanvasFront.vue: рендеринг частиц, эффектов, leaderboard (Canvas front, z:2)
8. FogOfWar.vue: наложение fog of war mask поверх SVG-слоя
```

### Авторизация

```
1. Игрок → AuthScreen.vue: заполнение формы входа/регистрации
2. AuthScreen.vue → authApi.ts: POST /api/v1/auth/login или POST /api/v1/auth/register
3. auth → браузер: JWT устанавливается в httpOnly cookie сервером
4. authApi.ts → authStore: GET /api/v1/auth/me — сохранение профиля (имя, статистика)
5. useSocket.ts → game-server: Socket.IO connect — сервер извлекает JWT из cookie и валидирует
```

### Смерть и респаун

```
1. game-server → useSocket.ts: событие playerDied({victimId, killerId}) — gameStore фиксирует смерть
2. GameCanvas.vue → CanvasFront.vue: воспроизведение death-эффекта (шрапнель, screen shake)
3. App.vue → DeathOverlay.vue: отображение overlay с таймером 30 секунд
4. По истечении таймера: кнопка «Возродиться» с выбором класса активируется
5. Игрок → DeathOverlay.vue: выбор класса → playerRespawn({class}) отправлен
6. game-server → useSocket.ts: событие playerSpawned → gameStore обновляет состояние, DeathOverlay скрывается
```

## Code Map

### Tech Stack

| Технология | Версия | Назначение | Стандарт |
|-----------|--------|-----------|---------|
| Vue 3 | 3 | UI-фреймворк, Composition API | — |
| Vite | 5 | Сборщик, dev-сервер, HMR | — |
| TypeScript | 5 | Типизация | — |
| Pinia | 2 | State management (игровое состояние, auth) | — |
| Socket.IO client | 4 | WebSocket-транспорт к game-server | — |
| Canvas API | — | Рендеринг трейлов и эффектов (behind/front слои) | — |

### Пакеты

Код организован по функциональным слоям: компоненты (components/), composables с логикой (composables/), Pinia stores (stores/), HTTP-клиент (services/), общие типы (types/).

| Пакет | Назначение | Ключевые модули |
|-------|-----------|----------------|
| `game-client/app` | Инициализация и корневой компонент | `main.ts`, `App.vue` |
| `game-client/components/game` | Игровые Vue-компоненты рендеринга | `GameCanvas.vue`, `SvgLayer.vue`, `CanvasBehind.vue`, `CanvasFront.vue`, `FogOfWar.vue`, `HUD.vue` |
| `game-client/components/ui` | UI-экраны (вне игры) | `ClassSelectScreen.vue`, `DeathOverlay.vue`, `AuthScreen.vue` |
| `game-client/stores` | Pinia stores состояния | `gameStore.ts`, `authStore.ts` |
| `game-client/composables` | Бизнес-логика (composables) | `useSocket.ts`, `useGameInput.ts`, `useFogOfWar.ts`, `useRenderer.ts` |
| `game-client/services` | HTTP-клиент к auth REST API | `authApi.ts` |
| `game-client/types` | Shared-типы игровых событий Socket.IO | `game.ts` |

### Точки входа

- HTML: `src/game-client/index.html`
- App: `src/game-client/app/main.ts`
- Конфигурация: `src/game-client/vite.config.ts`, `src/game-client/tsconfig.json`

### Внутренние зависимости

```
app/main.ts → stores/gameStore.ts + stores/authStore.ts
app/App.vue → components/game/GameCanvas.vue + components/ui/
components/game/GameCanvas.vue → CanvasBehind.vue + SvgLayer.vue + CanvasFront.vue + FogOfWar.vue + HUD.vue
composables/useRenderer.ts → stores/gameStore.ts + composables/useFogOfWar.ts
composables/useSocket.ts → stores/gameStore.ts + stores/authStore.ts
composables/useGameInput.ts → composables/useSocket.ts
services/authApi.ts → stores/authStore.ts
```

**Как добавить новый функционал:**
- Новый UI-экран → создать компонент в `src/game-client/components/ui/`, добавить маршрут/условие отображения в `App.vue`
- Новое Socket.IO событие → добавить подписку в `composables/useSocket.ts`, добавить обработчик в `stores/gameStore.ts`, добавить тип в `types/game.ts`

### Makefile таргеты

| Таргет | Команда | Описание |
|--------|---------|----------|
| test | `make test-game-client` | Unit + integration тесты сервиса |
| lint | `make lint-game-client` | Линтинг кода сервиса |
| build | `make build-game-client` | Сборка Docker-образа |

## Зависимости

game-client зависит от двух сервисов: game-server (критическая зависимость — игра невозможна без реалтайм-соединения) и auth (некритическая — гостевой режим работает без auth). Также переиспользует shared-типы игровых событий из `types/game.ts`.

### game-server — реалтайм игровое состояние

game-client подключается к game-server через Socket.IO при загрузке страницы. При недоступности game-server игровой процесс полностью невозможен — клиент не может подключиться и начать игру.
Паттерн: **Conformist** (клиент полностью следует протоколу событий, определённому game-server).
См. [INT-1: Socket.IO события](game-server.md#socket-io-game-server--int-1).

### auth — аутентификация и статистика

game-client вызывает auth REST API для входа, регистрации, получения профиля и выхода. При недоступности auth гостевой режим продолжает работать; авторизованный вход и статистика недоступны.
Паттерн: **Conformist** (клиент следует REST API auth-сервиса).
См. [INT-2: auth REST API](auth.md#post-apiv1authregister).

### shared/types/game — игровые типы Socket.IO

game-client использует `src/game-client/types/game.ts` как источник shared-типов игровых событий Socket.IO, переиспользуемых совместно с game-server через TypeScript path alias `@shared/game`.
Роль: consumer + owner. Интерфейс: [conventions.md](../.system/conventions.md).

## Доменная модель

game-client реализует клиентский домен отображения игры. Основная сущность — `GameSession` (локальный снимок игрового состояния). Жизненный цикл `LocalPlayer`: connecting → class-select → alive → dead → class-select → alive.

### Агрегаты

| Агрегат | Описание |
|---------|----------|
| `GameSession` | Локальный (in-memory) снимок игрового состояния: коллекция `Player[]`, `Projectile[]`, `Wall[]`, `LeaderboardEntry[]`. Хранится в Pinia `gameStore`. |
| `LocalPlayer` | Текущий игрок: позиция, HP, класс, кулдауны способностей, статус (alive/dead/spectating). Хранится в Pinia `gameStore`. |

### Значения (Value Objects)

| Значение | Описание |
|----------|----------|
| `FogPolygon` | Массив вершин видимого полигона, пересчитывается каждый кадр через ray-casting в `useFogOfWar.ts`. Нет идентичности и жизненного цикла. |

### Инварианты

- Урон и смерть фиксируются только на основании событий от game-server (`playerHit`, `playerDied`) — клиент не засчитывает урон самостоятельно
- JWT хранится только в httpOnly cookie — не в localStorage и не в sessionStorage
- `guestId` генерируется браузером через `crypto.randomUUID()` и хранится только в `sessionStorage` (очищается при закрытии вкладки)

### Доменные события

| Событие | Описание |
|---------|----------|
| `PlayerMoved` | Клиентское событие ввода: `{playerId, x, y, angle}` — отправляется на game-server как `playerMove` |
| `PlayerShot` | `{playerId, x, y, angle, type: "normal" \| "sniper"}` — отправляется как `playerShoot` |
| `PlayerAbilityUsed` | `{playerId, class: "sniper"\|"tank"\|"assault", abilityType}` — отправляется как `playerAbility` |
| `PlayerDied` | Получено от сервера: `{victimId, killerId}` — запускает death-эффект и отображение DeathOverlay |
| `PlayerRespawned` | Получено от сервера: `{playerId, class, x, y, hp}` — обновляет gameStore, скрывает DeathOverlay |

## Границы автономии LLM

- **Свободно:** рендеринг Canvas/SVG (трейлы, частицы, визуальные эффекты), WASD + mouse обработка ввода, верстка и стили Vue-компонентов UI (экраны, HUD), интерполяция позиций между тиками
- **Флаг:** алгоритм ray-casting (useFogOfWar.ts) — изменение влияет на визуальное соответствие требованию REQ-7; типы игровых событий Socket.IO (types/game.ts) — shared-типы, изменение затрагивает game-server; логика кулдаунов на клиенте — дублирует серверные кулдауны, расхождение = CONFLICT
- **CONFLICT:** засчитывание урона или смерти на клиенте без подтверждения сервера (нарушение REQ-8, авторитетная модель); хранение JWT в localStorage (требование REQ-24, безопасность: только httpOnly cookie)

## Planned Changes

<!-- chain: 0002-multiplayer-2d-shooter -->
Из Design 0002:
- ADDED: новый сервис game-client (браузерный Vue 3 клиент игры)
- ADDED: § 2 API контракты — Socket.IO клиент (INT-1), REST API auth (INT-2): register, login, logout, me
- ADDED: § 3 Data Model — не применима (stateless браузерный клиент)
- ADDED: § 4 Потоки — гостевой вход, игровой цикл (рендеринг), авторизация, смерть и респаун
- ADDED: § 5 Code Map — Tech Stack (Vue 3, Vite, TypeScript, Pinia, Socket.IO client, Canvas API), пакеты, точки входа
- ADDED: § 6 Зависимости — game-server (Socket.IO, INT-1), auth (REST, INT-2), shared types/game.ts
- ADDED: § 7 Доменная модель — агрегаты GameSession, LocalPlayer, FogPolygon; события PlayerMoved, PlayerShot, PlayerAbilityUsed, PlayerDied, PlayerRespawned
- ADDED: § 8 Границы автономии LLM — Свободно: рендеринг, ввод, UI; Флаг: ray-casting, shared-типы, кулдауны; CONFLICT: засчитывание урона на клиенте, JWT в localStorage
<!-- /chain: 0002-multiplayer-2d-shooter -->

## Changelog

- **Создание сервиса** | DONE 2026-03-30 — первоначальная документация.
