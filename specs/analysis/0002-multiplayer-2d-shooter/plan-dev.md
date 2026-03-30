---
description: Многопользовательский 2D top-down шутер — браузерная аркада с тремя классами (Снайпер, Танк, Штурмовик), fog of war, реалтайм мультиплеером через Socket.IO, визуальными эффектами и базовыми аккаунтами. — проектирование распределения ответственностей между сервисами. — план тестов. — план разработки.
standard: specs/.instructions/analysis/plan-dev/standard-plan-dev.md
standard-version: v1.3
index: specs/analysis/README.md
parent: plan-test.md
status: RUNNING
milestone: v0.1.0
---

# 0002: Multiplayer 2d shooter — Plan Dev

## Резюме

Реализация многопользовательского 2D top-down шутера затрагивает 3 сервиса: game-client (Vue 3 + Vite), game-server (Node.js + Socket.IO), auth (Node.js + Express + PostgreSQL). Порядок реализации: auth → game-server → game-client → системные тесты.

Всего **60 TASK-N** (TASK-1..TASK-60): 6 INFRA (TASK-1..TASK-6), 9 per-service auth (TASK-7..TASK-15), 17 per-service game-server (TASK-16..TASK-32), 15 per-service game-client (TASK-33..TASK-47), 13 системных тестов (TASK-48..TASK-60: 1 INFRA + 12 тестовых). Средняя сложность: 4.5/10. INFRA-задач: 7 из 60 = 11.7% (в пределах лимита 20%).

Ключевые кросс-сервисные зависимости: INFRA-задачи (TASK-1, TASK-2 — монорепо и shared-типы) блокируют все per-service задачи; TASK-7 (auth init, Prisma schema) блокирует TASK-21 (game-server jwtVerify, JWT_SECRET); TASK-16 (game-server init) блокирует TASK-47 (game-client integration-тест Socket.IO, INT-1); TASK-22 (game-server connectionHandler) блокирует TASK-47 (получение gameState при подключении); TASK-48 (e2e инфра) блокирует все системные TASK-49..TASK-60.

## Инфраструктура

### Задачи

#### TASK-1: Инициализация монорепо и структуры проекта
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** —
- **TC:** INFRA
- **Источник:** SVC-1 § 5, SVC-2 § 5, SVC-3 § 5
- **Issue:** [#3](https://github.com/oogDZ/111/issues/3)
- **Type:** infra

Подзадачи:
- [x] 1.1. Создать корневой `package.json` с workspaces: `["src/game-client", "src/game-server", "src/auth"]`
- [x] 1.2. Создать директории `src/game-client/`, `src/game-server/`, `src/auth/`, `shared/`, `tests/`, `platform/`
- [x] 1.3. Создать корневой `.gitignore` (node_modules, dist, .env, prisma/migrations lock)
- [x] 1.4. Создать корневой `tsconfig.base.json` с общими компиляторными настройками и path alias `@shared/*`
- [x] 1.5. Создать `shared/game.ts` — пустой файл-заглушку для shared-типов (заполняется в TASK-2) (deps: 1.4)

#### TASK-2: Shared-типы игровых событий Socket.IO
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-1
- **TC:** INFRA
- **Источник:** SVC-1 § 5, SVC-2 § 5, SVC-1 § 6
- **Issue:** [#7](https://github.com/oogDZ/111/issues/7)
- **Type:** infra

Подзадачи:
- [x] 2.1. Определить в `shared/game.ts` интерфейсы: `Player`, `PlayerDelta`, `Projectile`, `Wall`, `LeaderboardEntry` согласно INT-1 контракту из Design
- [x] 2.2. Определить типы клиентских событий: `PlayerJoinPayload`, `PlayerMovePayload`, `PlayerShootPayload`, `PlayerAbilityPayload`, `PlayerRespawnPayload`
- [x] 2.3. Определить типы серверных событий: `GameStatePayload`, `GameStateDeltaPayload`, `PlayerHitPayload`, `PlayerDiedPayload`, `PlayerSpawnedPayload`, `PlayerLeftPayload`
- [x] 2.4. Экспортировать все типы и настроить путь `@shared/game` через `tsconfig.base.json` path alias (deps: 2.1, 2.2, 2.3)

#### TASK-3: Docker Compose для разработки
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-1
- **TC:** INFRA
- **Источник:** SVC-2 § 5, SVC-3 § 5, SVC-3 § 3
- **Issue:** [#11](https://github.com/oogDZ/111/issues/11)
- **Type:** infra

Подзадачи:
- [ ] 3.1. Создать `platform/docker/docker-compose.dev.yml` с сервисами: `postgres` (image: postgres:16), `auth`, `game-server`, `game-client`
- [ ] 3.2. Настроить сервис `postgres`: volume `pgdata`, healthcheck, порт 5432, переменные окружения `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`
- [ ] 3.3. Настроить сервис `auth`: build из `src/auth/Dockerfile`, depends_on postgres, переменные окружения `DATABASE_URL`, `JWT_SECRET`, `INTERNAL_SECRET`, порт 3001
- [ ] 3.4. Настроить сервис `game-server`: build из `src/game-server/Dockerfile`, depends_on auth (healthcheck), переменные окружения `JWT_SECRET`, `INTERNAL_SECRET`, `AUTH_URL`, порт 3000
- [ ] 3.5. Настроить сервис `game-client`: build из `src/game-client/Dockerfile` (dev mode с Vite proxy), depends_on game-server, порт 5173 (deps: 3.1)
- [ ] 3.6. Создать Docker internal network `shooter-net` — изолировать `POST /internal/match-result` от внешнего доступа (deps: 3.1)

#### TASK-4: Конфигурация переменных окружения
- **Сложность:** 2/10
- **Приоритет:** high
- **Зависимости:** TASK-3
- **TC:** INFRA
- **Источник:** SVC-2 § 9, SVC-3 § 9, SVC-3 § 2
- **Issue:** [#14](https://github.com/oogDZ/111/issues/14)
- **Type:** infra

Подзадачи:
- [x] 4.1. Создать `config/dev/.env.example` со всеми переменными окружения: `DATABASE_URL`, `JWT_SECRET`, `INTERNAL_SECRET`, `AUTH_URL`, `PORT` для каждого сервиса
- [x] 4.2. Создать `config/dev/.env` (не коммитится) с реальными значениями для разработки — добавить в `.gitignore`
- [x] 4.3. Убедиться, что каждый сервис читает переменные из `process.env` (не из хардкода): проверить `src/auth/`, `src/game-server/` (deps: 4.1)

#### TASK-5: Dockerfile для каждого сервиса
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-1, TASK-2
- **TC:** INFRA
- **Источник:** SVC-1 § 5, SVC-2 § 5, SVC-3 § 5
- **Issue:** [#19](https://github.com/oogDZ/111/issues/19)
- **Type:** infra

Подзадачи:
- [x] 5.1. Создать `src/auth/Dockerfile`: multi-stage (builder → runner), Node.js 20 LTS Alpine, копирование `shared/` для TypeScript types, `prisma generate`, `npm run build`
- [x] 5.2. Создать `src/game-server/Dockerfile`: multi-stage, Node.js 20 LTS Alpine, копирование `shared/` для `@shared/game` alias
- [x] 5.3. Создать `src/game-client/Dockerfile`: stage `dev` — Vite dev server (порт 5173 + proxy); stage `build` — `npm run build` → nginx (deps: 5.1, 5.2)

#### TASK-6: CI pipeline (GitHub Actions)
- **Сложность:** 5/10
- **Приоритет:** medium
- **Зависимости:** TASK-1, TASK-3, TASK-4, TASK-5
- **TC:** INFRA
- **Источник:** SVC-1 § 5, SVC-2 § 5, SVC-3 § 5
- **Issue:** [#24](https://github.com/oogDZ/111/issues/24)
- **Type:** infra

Подзадачи:
- [x] 6.1. Создать `.github/workflows/ci.yml`: trigger on push/PR к main, jobs: lint → unit-tests → integration-tests → build
- [x] 6.2. Job `lint`: установить зависимости, запустить `npm run lint` для каждого сервиса (ESLint + TypeScript check)
- [x] 6.3. Job `unit-tests`: запустить unit-тесты каждого сервиса (`npm test -- --testPathPattern unit`), отчёт покрытия
- [x] 6.4. Job `integration-tests`: поднять `docker-compose.dev.yml` (postgres + auth + game-server), запустить integration-тесты, остановить контейнеры (deps: 6.2, 6.3)
- [x] 6.5. Job `build`: собрать Docker-образы всех трёх сервисов, проверить что сборка проходит без ошибок (deps: 6.4)

## SVC-1: game-client

### Задачи

#### TASK-33: Инициализация проекта game-client (package.json, vite.config, tsconfig, main.ts)
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-1, TASK-2
- **TC:** TC-71, TC-1
- **Источник:** SVC-1 § 5, SVC-1 § 9
- **Issue:** [#2](https://github.com/oogDZ/111/issues/2)
- **Type:** feature

Подзадачи:
- [x] 33.1. Создать `src/game-client/package.json` с зависимостями: vue@3, pinia@2, socket.io-client@4, vite@5; devDependencies: typescript@5, @vitejs/plugin-vue, vitest, @vue/test-utils, jsdom, @types/node
- [x] 33.2. Создать `src/game-client/vite.config.ts` — конфигурация Vite с `@vitejs/plugin-vue`; proxy: `/api` → `http://auth:3001`, `/socket.io` → `http://game-server:3000`; test: vitest + jsdom environment
- [x] 33.3. Создать `src/game-client/tsconfig.json` (extends `../../tsconfig.base.json`), paths: `@shared/game` → `../../shared/game.ts`, include: `src/**/*`
- [x] 33.4. Создать `src/game-client/index.html` — точка входа HTML, подключение `<script type="module" src="/app/main.ts">`
- [x] 33.5. Создать `src/game-client/app/main.ts` — инициализация Vue, установка Pinia (`createPinia()`), Router; монтировать `App.vue` в `#app` (deps: 33.1)
- [x] 33.6. Создать `src/game-client/app/App.vue` — корневой компонент: роутинг между экранами (AuthScreen / ClassSelectScreen / GameCanvas) через Vue Composition API и `v-if` на состояние authStore / gameStore

#### TASK-34: Pinia stores и useSocket composable
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-33, TASK-2
- **TC:** TC-2, TC-12, TC-15, TC-16
- **Источник:** SVC-1 § 4, SVC-1 § 5, SVC-1 § 9
- **Issue:** [#6](https://github.com/oogDZ/111/issues/6)
- **Type:** feature

Подзадачи:
- [x] 34.1. Создать `src/game-client/stores/gameStore.ts` — Pinia store `useGameStore`: state: `players: Player[]`, `projectiles: Projectile[]`, `walls: Wall[]`, `leaderboard: LeaderboardEntry[]`, `localPlayerId: string | null`, `connected: boolean`; использовать типы из `@shared/game`
- [x] 34.2. Добавить в gameStore actions: `applyGameState(payload)`, `applyDelta(payload)` — обновление players/projectiles/leaderboard из сервера; `removePlayer(playerId)` — удаление SVG-элемента при `playerLeft`
- [x] 34.3. Создать `src/game-client/stores/authStore.ts` — Pinia store `useAuthStore`: state: `user: {id, username} | null`, `guestId: string | null`, `isGuest: boolean`; action `initGuestSession()`: генерировать UUID через `crypto.randomUUID()`, сохранять в sessionStorage; `loadFromSession()` — восстановить guestId при повторной инициализации
- [x] 34.4. Создать `src/game-client/composables/useSocket.ts` — инициализировать `socket = io(url, { query: { guestId } })` при гостевом режиме; подписаться на события: `gameState` → `gameStore.applyGameState`, `gameStateDelta` → `gameStore.applyDelta`, `playerSpawned` → добавить в store, `playerLeft` → `gameStore.removePlayer`, `playerHit`/`playerDied` → emit событие через mitt или store action; экспортировать `socket` и `connect()`
- [x] 34.5. Реализовать обработку `error({code: "ROOM_FULL"})` в useSocket.ts: установить флаг `roomFull: true` в gameStore; отобразить пользователю сообщение «Комната полна» (deps: 34.4)

#### TASK-35: useGameInput composable (WASD + мышь + Q)
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-34
- **TC:** TC-5, TC-6, TC-7, TC-8, TC-9, TC-10
- **Источник:** SVC-1 § 1, SVC-1 § 2, SVC-1 § 4
- **Issue:** [#12](https://github.com/oogDZ/111/issues/12)
- **Type:** feature

Подзадачи:
- [x] 35.1. Создать `src/game-client/composables/useGameInput.ts` — слушать `keydown`/`keyup` на `window`: WASD → формировать вектор движения; Q → ability; throttle отправки `playerMove` до 20/сек (50ms интервал через `setInterval` или `requestAnimationFrame`); повторные нажатия в пределах 50ms объединяются (TC-5)
- [x] 35.2. Реализовать отправку `playerMove({x, y, angle})` через `socket.emit` — вычислять `angle` от позиции курсора мыши относительно центра canvas; слушать `mousemove` на игровом canvas (deps: 35.1)
- [x] 35.3. Реализовать ЛКМ (`mousedown`, кнопка 0) → `socket.emit("playerShoot", {x, y, angle, type: "normal"})`; немедленное визуальное отображение снаряда на клиенте до подтверждения (TC-6)
- [x] 35.4. Реализовать ПКМ (`mousedown`, кнопка 2) для Снайпера: зажать ПКМ → viewport zoom ×1.6 (scale CSS transform или camera scale), прицельная рамка через SVG circle; отпустить → вернуть scale 1.0 (TC-7)
- [x] 35.5. Реализовать Q-ability по классу: `"sniper"` → `socket.emit("playerAbility", {class: "sniper"})`; `"tank"` → показать индикатор зарядки 1 секунду, затем emit (TC-9); `"assault"` → emit мгновенно (TC-10); проверять кулдаун из gameStore перед emit (deps: 35.1)
- [x] 35.6. [Флаг] Добавить в gameStore `abilityCooldownActive`/`abilityCharging`/`triggerAbilityCooldown()` для UI-индикатора кулдауна (дублирует серверный кулдаун — только UI, сервер авторитетен)

#### TASK-36: useFogOfWar composable (ray-casting)
- **Сложность:** 7/10
- **Приоритет:** high
- **Зависимости:** TASK-34
- **TC:** TC-11
- **Источник:** SVC-1 § 5, SVC-1 § 9
- **Issue:** [#16](https://github.com/oogDZ/111/issues/16)
- **Type:** feature

Подзадачи:
- [x] 36.1. Создать `src/game-client/composables/useFogOfWar.ts` — функция `computeFogPolygon(playerPos, walls, mapSize)`: вычислить все "endpoint" лучи: для каждой стены — 4 угла ± небольшой epsilon угла; добавить лучи к границам карты (4 угла + 4 стороны)
- [x] 36.2. Реализовать ray-casting: для каждого луча из списка endpoints — ray-segment intersection с каждым отрезком стены; найти ближайшее пересечение (минимальная t); если нет стен — луч достигает границы карты; вернуть `FogPolygon` — массив точек в порядке обхода угла
- [x] 36.3. Обеспечить корректность: точки за стеной не входят в полигон видимости (TC-11); граничные вершины стен включаются; открытая область полностью видима; отсортировать точки полигона по углу от позиции игрока (deps: 36.1, 36.2)
- [x] 36.4. Оптимизировать: пересчитывать полигон только при изменении позиции игрока или обновлении стен; кешировать WALLS как константу (deps: 36.2)

#### TASK-37: useRenderer composable (rAF loop, интерполяция) + GameCanvas.vue
- **Сложность:** 6/10
- **Приоритет:** high
- **Зависимости:** TASK-34, TASK-36
- **TC:** TC-71, TC-12, TC-17
- **Источник:** SVC-1 § 4, SVC-1 § 5, SVC-1 § 9
- **Issue:** [#21](https://github.com/oogDZ/111/issues/21)
- **Type:** feature

Подзадачи:
- [x] 37.1. Создать `src/game-client/composables/useRenderer.ts` — `requestAnimationFrame` loop с целью 60 fps; вычислять `dt` между кадрами; интерполировать позиции игроков между серверными тиками (50ms) для плавного движения: `interpolatedPos = prevPos + (targetPos - prevPos) * (timeSinceLastTick / TICK_MS)` (TC-12)
- [x] 37.2. Реализовать логику камеры: viewport 800×600 центрируется на позиции локального игрока; `cameraX = clamp(playerX - 400, 0, 2400 - 800)`, `cameraY = clamp(playerY - 300, 0, 1800 - 600)`; применять transform offset ко всем слоям (TC-17)
- [x] 37.3. Создать `src/game-client/components/game/GameCanvas.vue` — монтировать 3 слоя: `<canvas id="behind" style="z-index:0">` (CanvasBehind), `<svg id="objects" style="z-index:1">` (SvgLayer), `<canvas id="front" style="z-index:2">` (CanvasFront); каждый слой `width=800, height=600`; поверх — FogOfWar overlay и HUD (TC-71)
- [x] 37.4. Реализовать изменение размеров при fullscreen: слушать событие `fullscreenchange`; пересчитывать размеры canvas/svg при входе и выходе из fullscreen (deps: 37.3)

#### TASK-38: SvgLayer.vue (игровые объекты: игроки, стены, снаряды, HP-бары)
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-37, TASK-34
- **TC:** TC-12, TC-15, TC-16
- **Источник:** SVC-1 § 4, SVC-1 § 5
- **Issue:** [#26](https://github.com/oogDZ/111/issues/26)
- **Type:** feature

Подзадачи:
- [x] 38.1. Создать `src/game-client/components/game/SvgLayer.vue` — SVG с `viewBox="0 0 800 600"`; применять camera transform через `<g :transform="cameraTransform">`; рендерить: `<rect>` для стен (из gameStore.walls), `<circle r="16">` для каждого игрока (из интерполированных позиций), `<circle r="4">` для снарядов
- [x] 38.2. Реализовать HP-бар для каждого игрока: `<rect>` шириной `(hp/maxHp) * 30` зелёного цвета над кружком игрока; обновляться при каждом `gameStateDelta` (TC-12)
- [x] 38.3. Реализовать удаление SVG-элемента игрока при получении `playerLeft({playerId})` — убрать из reactive массива `players` в gameStore; Vue автоматически удалит DOM-элемент (TC-15)
- [x] 38.4. Реализовать сортировку leaderboard на Canvas front: передать `leaderboard` из gameStore в CanvasFront через props для отрисовки таблицы лидеров (TC-16); SVG-слой не рисует leaderboard напрямую

#### TASK-39: CanvasBehind.vue (трейлы) + CanvasFront.vue (частицы, эффекты, leaderboard)
- **Сложность:** 6/10
- **Приоритет:** medium
- **Зависимости:** TASK-37, TASK-34
- **TC:** TC-13, TC-16
- **Источник:** SVC-1 § 4, SVC-1 § 5
- **Issue:** [#30](https://github.com/oogDZ/111/issues/30)
- **Type:** feature

Подзадачи:
- [x] 39.1. Создать `src/game-client/components/game/CanvasBehind.vue` — получить 2D context canvas#behind; в rAF loop: очищать canvas с `globalAlpha=0.85` (fade-out трейлов); рисовать трейлы снарядов: для каждого снаряда хранить `trail: Point[]` (последние 8 позиций) и рисовать линию с убывающим alpha
- [x] 39.2. Создать `src/game-client/components/game/CanvasFront.vue` — получить 2D context canvas#front; в rAF loop: очищать canvas; рисовать таблицу лидеров (leaderboard) в правом верхнем углу — `ctx.fillText` для каждой записи (TC-16)
- [x] 39.3. Реализовать в CanvasFront частицы при попадании (TC-13): при получении `playerHit` — создать 8-12 частиц (`x, y, vx, vy, life`) в точке попадания; в каждом кадре обновлять позицию частиц и уменьшать `life`; рисовать `fillRect(2×2)` с убывающим alpha
- [x] 39.4. Реализовать screen shake при получении `playerHit` для локального игрока (TC-13): смещать transform GameCanvas.vue на `(random(-5,5), random(-5,5))` в течение 300ms, затем вернуть в 0 (deps: 39.3)
- [x] 39.5. Реализовать шрапнель и лазер-эффект в CanvasFront: при `playerHit.type === "laser"` — нарисовать луч `ctx.strokeStyle="#ff0"` от Танка до цели; при `playerHit.type === "normal"` — только частицы (deps: 39.3)

#### TASK-40: FogOfWar.vue overlay
- **Сложность:** 4/10
- **Приоритет:** medium
- **Зависимости:** TASK-37, TASK-36
- **TC:** TC-11
- **Источник:** SVC-1 § 5, SVC-1 § 9
- **Issue:** [#33](https://github.com/oogDZ/111/issues/33)
- **Type:** feature

Подзадачи:
- [x] 40.1. Создать `src/game-client/components/game/FogOfWar.vue` — SVG overlay поверх GameCanvas; использовать `<clipPath id="fogClip">` с `<polygon :points="fogPolygon">` для обрезки видимой области; за пределами полигона — полупрозрачный тёмный `<rect>` (rgba(0,0,0,0.7))
- [x] 40.2. Вызывать `useFogOfWar().computeFogPolygon(localPlayerPos, walls, mapSize)` каждый rAF тик при изменении позиции игрока; передавать результат в `<polygon :points>` как строку `"x1,y1 x2,y2 ..."`
- [x] 40.3. Применять camera transform к fog overlay синхронно с SvgLayer и CanvasBehind/Front (deps: 40.1, 40.2)

#### TASK-41: HUD.vue (кулдауны способностей, fullscreen)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-34, TASK-35
- **TC:** TC-4, TC-8, TC-9, TC-10, TC-18
- **Источник:** SVC-1 § 2, SVC-1 § 4
- **Issue:** [#36](https://github.com/oogDZ/111/issues/36)
- **Type:** feature

Подзадачи:
- [x] 41.1. Создать `src/game-client/components/game/HUD.vue` — фиксированный overlay поверх игрового поля; отображать индикатор кулдауна способности: `<div>` с убывающей шириной/цветом или круговой progress; значение кулдауна из gameStore.localPlayer.abilityCooldown (TC-4, TC-8, TC-9, TC-10)
- [x] 41.2. Реализовать таймер кулдауна на клиенте: при отправке ability — установить `cooldownRemaining = COOLDOWN_MS`; уменьшать на `dt` в rAF loop; кнопка Q недоступна пока `cooldownRemaining > 0` (флаг в HUD) (deps: 41.1)
- [x] 41.3. Реализовать кнопку Fullscreen в HUD: `<button @click="toggleFullscreen">⛶</button>`; в обработчике: `document.documentElement.requestFullscreen()` при `!isFullscreen`, `document.exitFullscreen()` при `isFullscreen`; слушать `fullscreenchange` для синхронизации состояния (TC-18)
- [x] 41.4. Реализовать индикатор зарядки Танка в HUD: при нажатии Q для класса `"tank"` — показать прогресс-бар заполняющийся за 1 секунду; по завершении — emit способности (deps: 41.2)
- [ ] 41.5. [Флаг] Верифицировать что `cooldownRemaining` в gameStore используется только для UI-отображения и не влияет на серверную логику (CONFLICT: логика кулдаунов дублирует сервер)

#### TASK-42: ClassSelectScreen.vue и DeathOverlay.vue
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-34
- **TC:** TC-3, TC-4, TC-14
- **Источник:** SVC-1 § 4, SVC-1 § 5
- **Issue:** [#40](https://github.com/oogDZ/111/issues/40)
- **Type:** feature

Подзадачи:
- [ ] 42.1. Создать `src/game-client/components/ui/ClassSelectScreen.vue` — отображать после получения `gameState` (пока localPlayer.class === null); три кнопки: Снайпер, Танк, Штурмовик; при выборе — `socket.emit("playerJoin", {class, name})`; переходить к GameCanvas (TC-3, TC-4)
- [ ] 42.2. Создать `src/game-client/components/ui/DeathOverlay.vue` — показывать при `playerDied.playerId === localPlayerId`; отображать таймер 30 секунд обратного отсчёта (setInterval, убывание каждую секунду); кнопка «Возродиться» `disabled` первые 30 секунд (TC-14)
- [ ] 42.3. Реализовать активацию кнопки «Возродиться» после 30 секунд: выбор нового класса из трёх опций; при подтверждении — `socket.emit("playerRespawn", {class})`; скрыть DeathOverlay при получении `playerSpawned` для localPlayerId (deps: 42.2)

#### TASK-43: authApi.ts + AuthScreen.vue (гостевой вход, логин, регистрация)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-33, TASK-34
- **TC:** TC-2, TC-3
- **Источник:** SVC-1 § 2, SVC-1 § 4, SVC-1 § 9
- **Issue:** [#44](https://github.com/oogDZ/111/issues/44)
- **Type:** feature

Подзадачи:
- [x] 43.1. Создать `src/game-client/services/authApi.ts` — обёртки над нативным `fetch`: `login(username, password)` → `POST /api/v1/auth/login`; `register(username, password)` → `POST /api/v1/auth/register`; `logout()` → `POST /api/v1/auth/logout`; `getMe()` → `GET /api/v1/auth/me`; обрабатывать ответы 200/201/400/401/409/422 через `response.json()`
- [x] 43.2. Создать `src/game-client/components/ui/AuthScreen.vue` — экран с тремя вкладками/режимами: «Войти», «Зарегистрироваться», «Играть как гость»; формы с полями username/password (deps: 43.1)
- [x] 43.3. Реализовать «Играть как гость»: вызвать `authStore.initGuestSession()` → подключиться через useSocket с guestId; при успешном подключении и получении `gameState` — перейти к ClassSelectScreen (TC-2, TC-3)
- [x] 43.4. Реализовать «Войти»: вызвать `authApi.login(username, password)` → при 200 — `authApi.getMe()` → сохранить профиль в authStore; подключиться через useSocket с JWT cookie (автоматически через браузер); отображать ошибки 401/422 в форме (deps: 43.1, 43.3)
- [x] 43.5. Реализовать «Зарегистрироваться»: `authApi.register(username, password)` → при 201 — автоматически вызвать login; отображать ошибки 409 (занят username) и 422 (валидация) (deps: 43.4)

#### TASK-44: Unit-тесты (guestId, stores, fog of war, ввод, fullscreen, leaderboard, viewport)
- **Сложность:** 6/10
- **Приоритет:** high
- **Зависимости:** TASK-33, TASK-34, TASK-35, TASK-36, TASK-41
- **TC:** TC-1, TC-5, TC-6, TC-7, TC-8, TC-9, TC-10, TC-11, TC-16, TC-17, TC-18
- **Источник:** SVC-1 § 4, SVC-1 § 5
- **Issue:** [#47](https://github.com/oogDZ/111/issues/47)
- **Type:** test

Подзадачи:
- [x] 44.1. Создать `src/game-client/tests/unit/authStore.test.ts` — тест TC-1: `authStore.initGuestSession()` генерирует UUID и сохраняет в sessionStorage; `loadFromSession()` возвращает тот же guestId; второй вызов `initGuestSession()` не перезаписывает существующий (deps: TASK-34)
- [x] 44.2. Создать `src/game-client/tests/unit/fogOfWar.test.ts` — тест TC-11 с fixture `fog_map_with_walls`: `computeFogPolygon` возвращает полигон, где точки за стеной не включены; граничные вершины стен включены; открытая область полностью видима (deps: TASK-36)
- [x] 44.3. Создать `src/game-client/tests/unit/gameInput.test.ts` — тест TC-5: throttle WASD: два keydown за 30ms → один `playerMove` emit; тест TC-6: mousedown ЛКМ → `playerShoot({type: "normal"})` эмитируется; тест TC-7: mousedown ПКМ (Снайпер) → zoom ×1.6 (deps: TASK-35)
- [x] 44.4. Тесты TC-8, TC-9, TC-10 в `gameInput.test.ts`: Q при готовом кулдауне (Снайпер) → emit `playerAbility({class: "sniper"})`; Q (Танк) → показывает индикатор 1с, затем emit; Q (Штурмовик) → emit мгновенно; Q при активном кулдауне → emit не вызывается (deps: 44.3)
- [x] 44.5. Создать `src/game-client/tests/unit/gameStore.test.ts` — тест TC-16: `applyDelta` с `leaderboard_state` → store.leaderboard отсортирован по kills DESC; тест TC-17: camera clamp при playerPos={x:1200,y:900} → cameraX=800, cameraY=600; тест TC-18: `toggleFullscreen` вызывает `document.documentElement.requestFullscreen` (мок) (deps: TASK-34, TASK-37, TASK-41)

#### TASK-45: Unit-тесты (gameStateDelta, playerHit, playerDied, playerLeft)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-34, TASK-38, TASK-42
- **TC:** TC-12, TC-13, TC-14, TC-15
- **Источник:** SVC-1 § 4, SVC-1 § 5
- **Issue:** [#51](https://github.com/oogDZ/111/issues/51)
- **Type:** test

Подзадачи:
- [ ] 45.1. Создать `src/game-client/tests/unit/socketEvents.test.ts` — мокировать socket.io-client; тест TC-12: получение `gameStateDelta` с fixture `game_state_delta` → `gameStore.players` обновлён; позиции интерполируются (проверить промежуточное значение между prev и target)
- [ ] 45.2. Тест TC-13: получение `playerHit` с fixture `player_hit_event` → в CanvasFront создаются частицы (particles.length > 0); screen shake активирован (shakeRemaining > 0) для localPlayerId
- [ ] 45.3. Тест TC-14: получение `playerDied` с fixture `player_death_event` для localPlayerId → DeathOverlay visible; кнопка «Возродиться» disabled; через 30 секунд (fake timers) кнопка enabled (deps: TASK-42)
- [ ] 45.4. Тест TC-15: получение `playerLeft` с fixture `player_left_event` → `gameStore.players` не содержит playerId; SvgLayer не рендерит соответствующий `<circle>` (deps: TASK-38)

#### TASK-46: Unit-тест инициализации 3 слоёв рендеринга (TC-71)
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-37
- **TC:** TC-71, TC-4
- **Источник:** SVC-1 § 5
- **Issue:** [#53](https://github.com/oogDZ/111/issues/53)
- **Type:** test

Подзадачи:
- [x] 46.1. Создать `src/game-client/tests/unit/gameCanvas.test.ts` — смонтировать `GameCanvas.vue` через `@vue/test-utils` с jsdom; тест TC-71: проверить, что в DOM присутствует `canvas#behind` с `z-index: 0`, `svg#objects` с `z-index: 1`, `canvas#front` с `z-index: 2`; все три элемента имеют `width=800, height=600` (fixture `render_layers_init`)
- [x] 46.2. Тест TC-4: после `gameStore.applyGameState(game_state_snapshot)` — ClassSelectScreen отображается; после emit `playerJoin` — GameCanvas монтируется, HUD виден с индикатором кулдауна (deps: 46.1)

#### TASK-47: Integration-тест гостевого подключения (Socket.IO + game-server)
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-34, TASK-43
- **TC:** TC-2, TC-3
- **Источник:** SVC-1 § 4, SVC-1 § 2, INT-1
- **Кросс-зависимости:** TASK-16 (game-server init), TASK-22 (connectionHandler) — см. таблицу кросс-сервисных зависимостей
- **Issue:** [#56](https://github.com/oogDZ/111/issues/56)
- **Type:** test

Подзадачи:
- [x] 47.1. Создать `src/game-client/tests/integration/guestConnection.test.ts` — поднять реальный game-server Socket.IO в памяти (как в TASK-29); инициализировать useSocket с `guestId` из fixture `guest_session`
- [x] 47.2. Тест TC-2: `socket.connect()` без JWT cookie → соединение устанавливается; в течение 500ms клиент получает событие `gameState` с `{players: [], walls: [...]}` из game-server (deps: 47.1)
- [x] 47.3. Тест TC-3: после получения `gameState` → `gameStore.connected = true`; `ClassSelectScreen` отображается (три опции: Снайпер, Танк, Штурмовик) (deps: 47.2)

## SVC-2: game-server

### Задачи

#### TASK-16: Инициализация проекта game-server (package.json, tsconfig, точка входа)
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-1, TASK-2
- **TC:** TC-19, TC-22
- **Источник:** SVC-2 § 5
- **Issue:** [#1](https://github.com/oogDZ/111/issues/1)
- **Type:** feature

Подзадачи:
- [x] 16.1. Создать `src/game-server/package.json` с зависимостями: socket.io, express (HTTP для health + /internal); devDependencies: typescript, @types/node, @types/express, tsx, jest, @types/jest, ts-jest
- [x] 16.2. Создать `src/game-server/tsconfig.json` (extends `../../tsconfig.base.json`), outDir: `dist`, rootDir: `src`, paths: `@shared/game` → `../../shared/game.ts`
- [x] 16.3. Создать `src/game-server/src/index.ts` — точка входа: создать HTTP-сервер через `http.createServer`, attach Socket.IO server, запустить `TickLoop`, слушать на `PORT` из process.env (default 3000)
- [x] 16.4. Зарегистрировать в `index.ts` placeholder для Socket.IO `connection` → подключение `connectionHandler` (заглушка); передача `GameState` — TASK-17+TASK-22

#### TASK-17: GameState — in-memory состояние матча
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-16, TASK-2
- **TC:** TC-19, TC-29, TC-32, TC-33
- **Источник:** SVC-2 § 7, SVC-2 § 5
- **Issue:** [#5](https://github.com/oogDZ/111/issues/5)
- **Type:** feature

Подзадачи:
- [x] 17.1. Создать `src/game-server/game/GameState.ts` — класс `GameState` с полями: `players: Map<string, PlayerState>`, `projectiles: Map<string, Projectile>`, `leaderboard: LeaderboardEntry[]`; использовать типы из `@shared/game`
- [x] 17.2. Реализовать методы `addPlayer(socketId, playerState)`, `removePlayer(socketId)`, `getPlayer(socketId)`, `getAllPlayers()` — thread-safe работа с `Map`
- [x] 17.3. Реализовать методы `addProjectile(projectile)`, `removeProjectile(id)`, `getAllProjectiles()`
- [x] 17.4. Реализовать метод `updateLeaderboard()` — пересчёт `leaderboard` из `players` по `kills` DESC; вызывается после каждой смерти
- [x] 17.5. Реализовать метод `buildDelta()` — формирует `GameStateDeltaPayload` для broadcast: `{players: PlayerDelta[], projectiles: Projectile[], leaderboard: LeaderboardEntry[]}` (deps: 17.1, 17.4)

#### TASK-18: MapConfig и ClassConfig
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-16
- **TC:** TC-30, TC-31, TC-25
- **Источник:** SVC-2 § 5, SVC-2 § 9
- **Issue:** [#10](https://github.com/oogDZ/111/issues/10)
- **Type:** feature

Подзадачи:
- [x] 18.1. Создать `src/game-server/game/MapConfig.ts` — экспортировать константу `WALLS: Wall[]` (10 прямоугольных стен на карте 2400×1800) и `SPAWN_POINTS: {x: number, y: number}[]` (минимум 4 точки)
- [x] 18.2. Создать `src/game-server/game/ClassConfig.ts` — экспортировать `CLASS_CONFIG` с параметрами для каждого класса: `sniper: {hp: 100, speed: 4, damage: 10, abilityDamage: 20, abilityCooldown: 5000, projectileSpeed: 56}`, `tank: {hp: 200, speed: 3, damage: 10, laserMultiplier: 3, abilityCooldown: 5000, chargeTime: 1000, projectileSpeed: 16}`, `assault: {hp: 100, speed: 4.8, damage: 10, dashDistance: 150, abilityCooldown: 3000, projectileSpeed: 16}`
- [x] 18.3. Реализовать функцию `getSpawnPoint(players: PlayerState[])` — вернуть наиболее удалённую точку спавна от ближайшего игрока (deps: 18.1)

#### TASK-19: PhysicsEngine — коллизии и перемещение снарядов
- **Сложность:** 6/10
- **Приоритет:** high
- **Зависимости:** TASK-17, TASK-18
- **TC:** TC-23, TC-24, TC-25, TC-27
- **Источник:** SVC-2 § 5, SVC-2 § 9, SVC-2 § 4
- **Issue:** [#17](https://github.com/oogDZ/111/issues/17)
- **Type:** feature

Подзадачи:
- [x] 19.1. Создать `src/game-server/game/PhysicsEngine.ts` — функция `moveProjectiles(projectiles, dt)`: обновить `x += Math.cos(angle) * speed * dt`, `y += Math.sin(angle) * speed * dt` для каждого снаряда; удалить вышедшие за границы карты (2400×1800)
- [x] 19.2. Реализовать `checkProjectileWallCollision(projectile, wall)` — AABB-пересечение: проверить, что позиция снаряда попадает в `[wall.x, wall.x+wall.width] × [wall.y, wall.y+wall.height]`; вернуть `boolean`
- [x] 19.3. Реализовать `checkProjectilePlayerCollision(projectile, player)` — circle-пересечение: `dist(projectile, player) <= PLAYER_RADIUS (16px)`; исключить owner (`projectile.ownerId === player.id`); вернуть `boolean`
- [x] 19.4. Реализовать `processTick(gameState, walls)` — для каждого снаряда: вызвать `moveProjectiles`, затем проверить коллизии с стенами (удалить) и с игроками (применить урон через `gameState`); вернуть список `HitResult[]` (deps: 19.1, 19.2, 19.3)
- [x] 19.5. Реализовать `checkDashCollision(fromPos, toPos, walls)` — проверить, не проходит ли dash Штурмовика сквозь стену (отрезок vs AABB); скорректировать `toPos` при коллизии (deps: 19.2)

#### TASK-20: TickLoop — фиксированный игровой цикл 20 tps
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-17, TASK-19
- **TC:** TC-22, TC-38
- **Источник:** SVC-2 § 4, SVC-2 § 9
- **Issue:** [#22](https://github.com/oogDZ/111/issues/22)
- **Type:** feature

Подзадачи:
- [x] 20.1. Создать `src/game-server/game/TickLoop.ts` — класс `TickLoop` с методом `start(gameState, io)`: запустить `setInterval(tick, 50)` (20 tps = 50ms интервал)
- [x] 20.2. Реализовать функцию `tick()`: (1) вызвать `PhysicsEngine.processTick(gameState, WALLS)`, (2) обработать HitResults — обновить HP, зафиксировать смерти, обновить leaderboard, (3) обновить таймеры кулдаунов способностей, (4) вызвать `io.emit('gameStateDelta', gameState.buildDelta())`
- [x] 20.3. Реализовать обработку смертей в `tick()`: при `hp <= 0` — фиксировать смерть жертвы, начислить kill убийце (`kills++`), вызвать `gameState.updateLeaderboard()`, emit `playerDied({victimId, killerId})` broadcast
- [x] 20.4. Реализовать метод `stop()` для остановки `setInterval` — используется при тестировании и graceful shutdown (deps: 20.1)

#### TASK-21: jwtVerify middleware — верификация JWT из Socket.IO handshake
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-16
- **TC:** TC-20, TC-21
- **Источник:** SVC-2 § 5, SVC-2 § 9
- **Issue:** [#27](https://github.com/oogDZ/111/issues/27)
- **Type:** feature

Подзадачи:
- [x] 21.1. Создать `src/game-server/middleware/jwtVerify.ts` — функция `extractUserFromHandshake(socket)`: извлечь cookie `token` из `socket.handshake.headers.cookie`, разобрать через `cookie` npm пакет или вручную
- [x] 21.2. Реализовать верификацию: `jsonwebtoken.verify(token, JWT_SECRET)` — при успехе вернуть `{userId, username}`; при ошибке (`JsonWebTokenError`, `TokenExpiredError`) — вернуть `null` (гостевой режим, не блокировать соединение)
- [x] 21.3. Применить `jwtVerify` в `connectionHandler` при установке соединения: если результат не `null` — привязать `userId` и `username` к `PlayerState`; иначе — использовать `guestId` из `socket.handshake.query.guestId`

#### TASK-22: connectionHandler — join, disconnect, spawn
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-17, TASK-18, TASK-21
- **TC:** TC-19, TC-20, TC-33, TC-34, TC-37
- **Источник:** SVC-2 § 4, SVC-2 § 5
- **Issue:** [#32](https://github.com/oogDZ/111/issues/32)
- **Type:** feature

Подзадачи:
- [x] 22.1. Создать `src/game-server/handlers/connectionHandler.ts` — обработчик события `connection`: создать `PlayerState` с `id: socket.id`, привязать userId/guestId через `jwtVerify`, выбрать spawn-точку через `MapConfig.getSpawnPoint`, добавить в `gameState.addPlayer`
- [x] 22.2. Реализовать отправку `gameState` новому игроку: emit `gameState({players: [...], walls: WALLS})`, broadcast остальным `playerSpawned({playerId, class: null, x, y, hp})` (ожидаем `playerJoin`)
- [x] 22.3. Обработать событие `playerJoin({class, name})`: обновить класс и характеристики из `ClassConfig`, установить `hp = maxHp`, emit broadcast `playerSpawned({playerId, class, x, y, hp})`
- [x] 22.4. Обработать событие `disconnect`: вызвать `gameState.removePlayer(socket.id)`, рассчитать `timePlayed = now - joinedAt`; если `userId !== null` — вызвать `authService.reportMatchResult(userId, kills, deaths, timePlayed)` async с retry; broadcast `playerLeft({playerId})`
- [x] 22.5. Реализовать лимит максимального числа игроков (REQ-27): при подключении 21-го игрока — emit `error({code: "ROOM_FULL"})` и вызвать `socket.disconnect()` (deps: 22.1)

#### TASK-23: inputHandler — playerMove, playerShoot, playerAbility, playerRespawn
- **Сложность:** 6/10
- **Приоритет:** high
- **Зависимости:** TASK-17, TASK-18, TASK-19, TASK-22
- **TC:** TC-26, TC-27, TC-28, TC-30, TC-31
- **Источник:** SVC-2 § 4, SVC-2 § 5
- **Issue:** [#37](https://github.com/oogDZ/111/issues/37)
- **Type:** feature

Подзадачи:
- [x] 23.1. Создать `src/game-server/handlers/inputHandler.ts` — обработчик `playerMove({x, y, angle})`: обновить позицию и угол в `gameState.getPlayer(socket.id)`; проверить границы карты (clamp до 2400×1800)
- [x] 23.2. Обработать `playerShoot({x, y, angle, type})`: создать `Projectile` с параметрами из `ClassConfig` (`speed`, `damage` по `type`); добавить через `gameState.addProjectile`
- [x] 23.3. Обработать `playerAbility({class})` для Снайпера: проверить кулдаун (`abilityCooldown === 0`); создать снайперский снаряд (`damage: 20, speed: 56`); установить `abilityCooldown = 5000`
- [x] 23.4. Обработать `playerAbility({class: "tank"})` — лазер: проверить кулдаун; запустить зарядку 1000ms через `setTimeout`; по завершении — ray-cast от позиции Танка: найти всех игроков на луче (расстояние до луча < 16px); нанести урон `10 * 3` каждому; broadcast `playerHit` для каждого; установить `abilityCooldown = 5000` (deps: 23.1)
- [x] 23.5. Обработать `playerAbility({class: "assault"})` — dash: проверить кулдаун; вычислить новую позицию `pos + 150 * direction`; проверить коллизию со стенами через `PhysicsEngine.checkDashCollision`; обновить позицию; установить `abilityCooldown = 3000`
- [x] 23.6. Обработать `playerRespawn({class})`: найти игрока в gameState (он остаётся с `alive: false`); обновить класс, HP, позицию (новый spawn point); установить `alive: true`; broadcast `playerSpawned`
- [x] 23.7. Реализовать отмену лазерной зарядки при disconnect (из TC-37): хранить `chargeTimeout` в `PlayerState`; в `disconnect` вызывать `clearTimeout(chargeTimeout)` (deps: 23.4)

#### TASK-24: authService — HTTP-клиент для POST /internal/match-result с retry
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-16
- **TC:** TC-34, TC-35
- **Источник:** SVC-2 § 5, SVC-2 § 4, INT-3
- **Issue:** [#41](https://github.com/oogDZ/111/issues/41)
- **Type:** feature

Подзадачи:
- [x] 24.1. Создать `src/game-server/services/authService.ts` — функция `reportMatchResult(userId, kills, deaths, timePlayed)`: отправить `POST {AUTH_URL}/internal/match-result` с заголовком `X-Internal-Secret: INTERNAL_SECRET` и body `{userId, kills, deaths, timePlayed}`; использовать `fetch` (Node 20 native)
- [x] 24.2. Реализовать retry логику: при сетевой ошибке или статусе >= 500 — повторить до 3 раз с задержками 1000ms, 2000ms, 4000ms (exponential backoff); после исчерпания попыток — логировать ошибку через `console.error`, не бросать исключение (не блокировать игру) (deps: 24.1)
- [x] 24.3. Обработать 404 (userId не найден) — логировать как WARNING, не повторять; 401 — логировать как ERROR (неверный INTERNAL_SECRET), не повторять (deps: 24.1)

#### TASK-25: Unit-тесты PhysicsEngine (коллизии AABB, circle, dash)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-19
- **TC:** TC-23, TC-24, TC-25, TC-27
- **Источник:** SVC-2 § 5, SVC-2 § 9
- **Issue:** [#45](https://github.com/oogDZ/111/issues/45)
- **Type:** test

Подзадачи:
- [ ] 25.1. Создать `src/game-server/tests/unit/physicsEngine.test.ts` — тест TC-23: `checkProjectileWallCollision` с `projectile_wall_collision` fixture — возвращает `true`, снаряд уничтожается, урон не начисляется
- [ ] 25.2. Тест TC-24: `checkProjectilePlayerCollision` с `projectile_player_collision` fixture — возвращает `true`, урон 10 начисляется, HP обновляется; снаряд `ownerId === targetId` — коллизия не засчитывается
- [ ] 25.3. Тест TC-25: снаряд типа `"sniper"` имеет `damage: 20` и `speed: 56`; при попадании в игрока урон 20 начисляется (использовать `sniper_projectile` fixture)
- [ ] 25.4. Тест TC-27 (dash): `checkDashCollision` — dash не проходит сквозь стену; позиция корректируется до границы стены; без стен — позиция = `pos + 150`

#### TASK-26: Unit-тесты GameState (PlayerState, leaderboard, buildDelta)
- **Сложность:** 3/10
- **Приоритет:** medium
- **Зависимости:** TASK-17
- **TC:** TC-29, TC-32
- **Источник:** SVC-2 § 7, SVC-2 § 5
- **Issue:** [#48](https://github.com/oogDZ/111/issues/48)
- **Type:** test

Подзадачи:
- [x] 26.1. Создать `src/game-server/tests/unit/gameState.test.ts` — тест TC-29: при HP <= 0 `updateLeaderboard()` корректно инкрементирует `kills` убийцы и `deaths` жертвы; leaderboard отсортирован по `kills` DESC
- [x] 26.2. Тест TC-32: `addPlayer` при 20 существующих игроках — тест проверяет, что connectionHandler вызывает `socket.disconnect()` (mock); при 19 — добавляется корректно
- [x] 26.3. Тест `buildDelta()`: возвращает корректную структуру `{players: PlayerDelta[], projectiles: Projectile[], leaderboard: LeaderboardEntry[]}`; delta содержит только изменённые поля (deps: 26.1)

#### TASK-27: Unit-тесты jwtVerify и ClassConfig/MapConfig
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-21, TASK-18
- **TC:** TC-20, TC-21, TC-30, TC-31
- **Источник:** SVC-2 § 5, SVC-2 § 9
- **Issue:** [#50](https://github.com/oogDZ/111/issues/50)
- **Type:** test

Подзадачи:
- [x] 27.1. Создать `src/game-server/tests/unit/jwtVerify.test.ts` — тест TC-20: `extractUserFromHandshake` с `connection_with_jwt` fixture — возвращает `{userId, username}`
- [x] 27.2. Тест TC-21: `extractUserFromHandshake` с `expired_jwt` fixture — возвращает `null`; соединение не блокируется (гостевой режим)
- [x] 27.3. Создать `src/game-server/tests/unit/classConfig.test.ts` — тест TC-31: `CLASS_CONFIG.sniper.speed === 4`, `CLASS_CONFIG.tank.speed === 3`, `CLASS_CONFIG.assault.speed === 4.8`
- [x] 27.4. Тест TC-30: после `playerRespawn` для класса `"sniper"` HP устанавливается в 100; для `"tank"` — 200; для `"assault"` — 100 (из `CLASS_CONFIG`)

#### TASK-28: Unit-тесты TickLoop (tick rate, кулдауны, лазер Танка)
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-20, TASK-23
- **TC:** TC-22, TC-26, TC-28, TC-37
- **Источник:** SVC-2 § 4, SVC-2 § 5
- **Issue:** [#54](https://github.com/oogDZ/111/issues/54)
- **Type:** test

Подзадачи:
- [ ] 28.1. Создать `src/game-server/tests/unit/tickLoop.test.ts` — тест TC-22: мокировать `setInterval`; за 1000ms (20 тиков × 50ms) `tick` вызван ровно 20 раз; использовать `jest.useFakeTimers()` и fixture `tick_loop_config`
- [ ] 28.2. Тест TC-26: смоделировать `playerAbility({class: "tank"})` с fixture `tank_laser_ability` — через 1000ms (fake timers) выполняется ray-cast; игроки на луче получают урон `10 * 3 = 30`; кулдаун устанавливается 5000ms; broadcast `playerHit` эмитируется для каждого задетого (mock `io.emit`)
- [ ] 28.3. Тест TC-28: повторный `playerAbility` при активном кулдауне (fixture `ability_on_cooldown`) — игнорируется, кулдаун не сбрасывается, эффект не применяется
- [ ] 28.4. Тест TC-37: disconnect во время зарядки лазера (fixture `disconnect_during_ability`) — `clearTimeout` вызван, `gameState` не содержит зависших снарядов после удаления игрока

#### TASK-29: Integration-тест подключения и tick loop (in-memory)
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-20, TASK-22, TASK-23
- **TC:** TC-19, TC-22, TC-33
- **Источник:** SVC-2 § 4, SVC-2 § 5
- **Issue:** [#57](https://github.com/oogDZ/111/issues/57)
- **Type:** test

Подзадачи:
- [x] 29.1. Создать `src/game-server/tests/integration/connection.test.ts` — поднять реальный Socket.IO сервер в памяти (без docker); подключить тестовый Socket.IO клиент с fixture `new_connection`
- [x] 29.2. Тест TC-19: клиент подключается — принимает событие `gameState` с `{players: [], walls: [...]}` в течение 100ms; broadcast `playerSpawned` получают остальные клиенты (добавить второй клиент)
- [x] 29.3. Тест TC-22: запустить TickLoop на 1 секунду (реальный таймер) — зафиксировать количество событий `gameStateDelta` = 20 ± 1; время между событиями не превышает 55ms
- [x] 29.4. Тест TC-33: клиент отключается (`socket.disconnect()`) — второй клиент получает `playerLeft({playerId})`; `gameState.getAllPlayers()` не содержит отключившегося игрока (deps: 29.2)

#### TASK-30: Integration-тест полного игрового цикла (стрельба, смерть, респаун)
- **Сложность:** 6/10
- **Приоритет:** high
- **Зависимости:** TASK-19, TASK-20, TASK-22, TASK-23
- **TC:** TC-24, TC-29, TC-30, TC-36
- **Источник:** SVC-2 § 4, SVC-2 § 5
- **Issue:** [#58](https://github.com/oogDZ/111/issues/58)
- **Type:** test

Подзадачи:
- [ ] 30.1. Создать `src/game-server/tests/integration/gameplay.test.ts` — поднять Socket.IO сервер в памяти; подключить двух клиентов; первый выполняет `playerJoin({class: "sniper", name: "P1"})`, второй — `playerJoin({class: "tank", name: "P2"})`
- [ ] 30.2. Тест TC-24: первый клиент отправляет `playerShoot` направленный в игрока P2 — через ≤ 3 тиков второй клиент получает `playerHit({victimId: P2, damage: 10, ...})`; HP P2 уменьшается
- [ ] 30.3. Тест TC-29: продолжать стрельбу до HP <= 0 — оба клиента получают `playerDied({victimId: P2, killerId: P1})`; leaderboard P1 имеет kills: 1; `gameState` обновлён корректно
- [ ] 30.4. Тест TC-30: после `playerDied` второй клиент отправляет `playerRespawn({class: "sniper"})` — оба клиента получают `playerSpawned({playerId: P2, class: "sniper", hp: 100})`
- [ ] 30.5. Тест TC-36: 20 клиентов подключаются одновременно (используя `Promise.all`) с fixture `concurrent_20_players` — все получают корректный `gameState`; нет race condition (deps: 30.1)

#### TASK-31: Integration-тест disconnect авторизованного игрока и retry к auth
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-24, TASK-22, TASK-3
- **TC:** TC-34, TC-35
- **Источник:** SVC-2 § 4, INT-3
- **Issue:** [#59](https://github.com/oogDZ/111/issues/59)
- **Type:** test

Подзадачи:
- [x] 31.1. Создать `src/game-server/tests/integration/disconnect.test.ts` — мокировать `authService.reportMatchResult` через `jest.spyOn`; подключить Socket.IO клиент с `connection_with_jwt` fixture (авторизованный)
- [x] 31.2. Тест TC-34: клиент отключается — `reportMatchResult` вызван один раз с `{userId, kills, deaths, timePlayed}` из fixture `authorized_disconnect`; гостевой клиент отключается — `reportMatchResult` НЕ вызван
- [x] 31.3. Тест TC-35: мокировать `fetch` так, чтобы первые 3 вызова возвращали 503, 4-й — успех; проверить `reportMatchResult` с fixture `auth_retry_scenario` — вызовов fetch = 4; задержки 1s, 2s, 4s использованы; игра не блокируется (использовать `jest.useFakeTimers()`) (deps: 31.2)

#### TASK-32: Load-тест broadcast 20 игроков (gameStateDelta latency)
- **Сложность:** 4/10
- **Приоритет:** medium
- **Зависимости:** TASK-20, TASK-30
- **TC:** TC-36, TC-38
- **Источник:** SVC-2 § 4, SVC-2 § 1
- **Issue:** [#60](https://github.com/oogDZ/111/issues/60)
- **Type:** test

Подзадачи:
- [ ] 32.1. Создать `src/game-server/tests/load/broadcast.test.ts` — поднять Socket.IO сервер; подключить 20 клиентов с fixture `tick_broadcast_load`; запустить TickLoop на 60 секунд
- [ ] 32.2. Измерить время формирования дельты: записывать timestamp начала и конца `buildDelta()` + emit; проверить, что задержка < 10ms (TC-38) на каждом тике
- [ ] 32.3. Тест TC-36: проверить, что все 20 клиентов получают каждый `gameStateDelta` в течение 100ms от начала тика; использовать Promise-массив с таймаутами (deps: 32.1)

## SVC-3: auth

### Задачи

#### TASK-7: Инициализация проекта auth (package.json, tsconfig, Prisma schema)
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-1
- **TC:** TC-39, TC-43, TC-47
- **Источник:** SVC-3 § 5, SVC-3 § 3
- **Issue:** [#4](https://github.com/oogDZ/111/issues/4)
- **Type:** feature

Подзадачи:
- [x] 7.1. Создать `src/auth/package.json` с зависимостями: express, prisma, @prisma/client, jsonwebtoken, bcryptjs, rate-limiter-flexible, cookie-parser; devDependencies: typescript, @types/* , ts-node-dev, jest, @types/jest, supertest, @types/supertest
- [x] 7.2. Создать `src/auth/tsconfig.json` (extends `../../tsconfig.base.json`), outDir: `dist`, rootDir: `src`, включить `prisma/` в exclude
- [x] 7.3. Создать `src/auth/prisma/schema.prisma` с моделями `User` (id UUID, username VARCHAR(20) UNIQUE, password_hash VARCHAR(60), created_at) и `PlayerStats` (user_id UUID PK FK → User, kills, deaths, time_played, updated_at) согласно SVC-3 § 3
- [x] 7.4. Выполнить `prisma migrate dev --name init` для генерации первой миграции в `src/auth/prisma/migrations/`
- [x] 7.5. Выполнить `prisma generate` для генерации Prisma Client TypeScript-клиента (deps: 7.3, 7.4)

#### TASK-8: Express app — точка входа, middleware, маршруты
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-7
- **TC:** TC-39, TC-44, TC-48, TC-49
- **Источник:** SVC-3 § 5, SVC-3 § 2, SVC-3 § 8
- **Issue:** [#8](https://github.com/oogDZ/111/issues/8)
- **Type:** feature

Подзадачи:
- [x] 8.1. Создать `src/auth/index.ts` — инициализация Express app, подключение middleware в порядке: helmet → cors → cookie-parser → rateLimiter (для /api/v1/auth/login, /api/v1/auth/register) → routes; запуск сервера на `PORT` из process.env (default 3001)
- [x] 8.2. Создать `src/auth/routes/authRoutes.ts` — маршруты `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`; middleware `jwtAuth` подключён только к `GET /api/v1/auth/me`
- [x] 8.3. Создать `src/auth/routes/internalRoutes.ts` — маршрут `POST /internal/match-result`; middleware `internalAuth` подключён к маршруту (deps: 8.2)
- [x] 8.4. Создать `src/auth/middleware/jwtAuth.ts` — Express middleware: извлечение JWT из `req.cookies.token`, верификация через `jsonwebtoken.verify(token, JWT_SECRET)`, установка `req.user = {id, username}` при успехе; ответ 401 при отсутствии или невалидном токене
- [x] 8.5. Создать `src/auth/middleware/internalAuth.ts` — проверка заголовка `X-Internal-Secret` по значению `INTERNAL_SECRET` из process.env; ответ 401 при несовпадении (deps: 8.3)

#### TASK-9: Rate limiting middleware (защита от брутфорса)
- **Сложность:** 3/10
- **Приоритет:** high
- **Зависимости:** TASK-8
- **TC:** TC-54, TC-55
- **Источник:** SVC-3 § 5, SVC-3 § 4, SVC-3 § 8
- **Issue:** [#13](https://github.com/oogDZ/111/issues/13)
- **Type:** feature

Подзадачи:
- [x] 9.1. Создать `src/auth/middleware/rateLimiter.ts` — инициализировать `RateLimiterMemory` (rate-limiter-flexible): `points: 6`, `duration: 60` (секунд); функция-middleware `loginRateLimiter` и `registerRateLimiter` по IP
- [x] 9.2. Реализовать логику: при превышении лимита вернуть 429 с `{"error": {"code": "RATE_LIMITED", "message": "Too many login attempts, try again in 60s"}}`; ключ rate limiter — `req.ip` (deps: 9.1)
- [x] 9.3. Подключить `loginRateLimiter` к `POST /api/v1/auth/login` и `registerRateLimiter` к `POST /api/v1/auth/register` в `src/auth/routes/authRoutes.ts` (deps: 9.1, 9.2)

#### TASK-10: authService — бизнес-логика register и login
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-7, TASK-8
- **TC:** TC-39, TC-40, TC-41, TC-42, TC-43, TC-44, TC-45, TC-46, TC-47, TC-57
- **Источник:** SVC-3 § 4, SVC-3 § 5, SVC-3 § 9
- **Issue:** [#18](https://github.com/oogDZ/111/issues/18)
- **Type:** feature

Подзадачи:
- [x] 10.1. Создать `src/auth/services/authService.ts` — функция `registerUser(username, password)`: валидация (username: 3–20 символов `[a-zA-Z0-9_]`, password: min 6); при невалидных данных бросать `ValidationError`
- [x] 10.2. Реализовать в `registerUser`: проверка уникальности username через Prisma; при дублировании бросать `ConflictError`; хеширование пароля bcryptjs (saltRounds=10); Prisma-транзакция: создание `users` + `player_stats` с нулями одновременно (REQ-24, SVC-3 § 9)
- [x] 10.3. Реализовать функцию `loginUser(username, password)`: найти пользователя по username — если не найден: бросать `UnauthorizedError`; `bcryptjs.compare(password, password_hash)` — если не совпало: бросать `UnauthorizedError` (единый ответ против user enumeration, SVC-3 § 9)
- [x] 10.4. Реализовать генерацию JWT в `loginUser`: `jsonwebtoken.sign({sub: userId, username}, JWT_SECRET, {expiresIn: "24h"})`; вернуть `{id, username, token}` (deps: 10.3)
- [x] 10.5. Создать `src/auth/controllers/authController.ts` — обработчики `register`, `login`, `logout`, `me`; `login` устанавливает httpOnly cookie `token` с флагами `HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`; `logout` очищает cookie `Max-Age=0`; `me` запрашивает профиль с JOIN player_stats (deps: 10.1, 10.2, 10.3, 10.4)

#### TASK-11: statsService — атомарное обновление статистики (match-result)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-7, TASK-8
- **TC:** TC-51, TC-52, TC-53, TC-56, TC-58
- **Источник:** SVC-3 § 4, SVC-3 § 5, SVC-3 § 9
- **Issue:** [#25](https://github.com/oogDZ/111/issues/25)
- **Type:** feature

Подзадачи:
- [x] 11.1. Создать `src/auth/services/statsService.ts` — функция `recordMatchResult(userId, kills, deaths, timePlayed)`: найти `player_stats` по userId через Prisma; при отсутствии бросать `NotFoundError`
- [x] 11.2. Реализовать атомарное обновление через Prisma `update` с `increment`: `kills: { increment: kills }`, `deaths: { increment: deaths }`, `time_played: { increment: timePlayed }`, `updated_at: new Date()` — исключает race condition (SVC-3 § 9)
- [x] 11.3. Создать `src/auth/controllers/internalController.ts` — обработчик `POST /internal/match-result`: вызывает `statsService.recordMatchResult`, возвращает 200 `{"success": true}`; ошибки 404 и 401 обрабатываются middleware (deps: 11.1, 11.2)

#### TASK-12: Unit-тесты authService (валидация, bcrypt, JWT)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-10
- **TC:** TC-40, TC-41, TC-42, TC-45, TC-46, TC-47, TC-50, TC-52, TC-53, TC-57
- **Источник:** SVC-3 § 5, SVC-3 § 9
- **Issue:** [#29](https://github.com/oogDZ/111/issues/29)
- **Type:** test

Подзадачи:
- [x] 12.1. Создать `src/auth/tests/unit/authService.test.ts` — мокировать Prisma Client; тест TC-40: `registerUser` с username длиной 2 — бросает `ValidationError`
- [x] 12.2. Тест TC-41: `registerUser` с username "user@name" — бросает `ValidationError`; TC-42: password длиной 5 — бросает `ValidationError`
- [x] 12.3. Тест TC-45: `loginUser` с неверным паролем — бросает `UnauthorizedError`; TC-46: `loginUser` с несуществующим username — бросает тот же `UnauthorizedError` (идентичный ответ)
- [x] 12.4. Тест TC-47: после `registerUser` поле `password_hash` содержит bcrypt-хеш (60 символов); открытый пароль не присутствует ни в одном поле (deps: 12.1)
- [x] 12.5. Тест TC-57: `loginUser` генерирует JWT с claims `{sub: userId, username}`, срок действия 24h; истёкший токен не принимается `jwtAuth` middleware (deps: 12.3)
- [x] 12.6. Тесты TC-50, TC-52, TC-53: `jwtAuth` middleware с невалидным JWT → 401; `internalAuth` с неверным секретом → 401; `statsService.recordMatchResult` с несуществующим userId → `NotFoundError` (deps: 12.1)

#### TASK-13: Integration-тесты register и login (PostgreSQL)
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-10, TASK-3
- **TC:** TC-39, TC-43, TC-44, TC-48, TC-49, TC-58
- **Источник:** SVC-3 § 4, SVC-3 § 5
- **Issue:** [#34](https://github.com/oogDZ/111/issues/34)
- **Type:** test

Подзадачи:
- [x] 13.1. Создать `src/auth/tests/integration/auth.test.ts` — настроить supertest с реальным Express app и тестовой PostgreSQL (из docker-compose); перед каждым тестом очищать таблицы `users`, `player_stats`
- [x] 13.2. Тест TC-39: `POST /api/v1/auth/register` с `valid_register` — ответ 201 с `{id, username}`; записи в `users` и `player_stats` (нули) созданы транзакционно в БД
- [x] 13.3. Тест TC-43: `POST /api/v1/auth/register` с `duplicate_username` (второй раз тот же username) — ответ 409 с `CONFLICT`; в `users` только одна запись
- [x] 13.4. Тест TC-44: `POST /api/v1/auth/login` с `valid_login` — ответ 200 с `{id, username}` и Set-Cookie `token=<JWT>; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`
- [x] 13.5. Тест TC-48: `POST /api/v1/auth/logout` — ответ 200, Set-Cookie с `Max-Age=0`; повторный вызов без cookie возвращает 200 (идемпотентен)
- [x] 13.6. Тест TC-49: `GET /api/v1/auth/me` с валидным JWT cookie (после login) — ответ 200 с `{id, username, stats: {kills, deaths, timePlayed}}`
- [x] 13.7. Тест TC-58: `GET /api/v1/auth/me` после register (нет матчей) — `stats: {kills: 0, deaths: 0, timePlayed: 0}` (deps: 13.2, 13.6)

#### TASK-14: Integration-тесты match-result и статистики (PostgreSQL)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-11, TASK-3
- **TC:** TC-51, TC-52, TC-53, TC-56
- **Источник:** SVC-3 § 4, SVC-3 § 5, SVC-3 § 9
- **Issue:** [#38](https://github.com/oogDZ/111/issues/38)
- **Type:** test

Подзадачи:
- [x] 14.1. Создать `src/auth/tests/integration/matchResult.test.ts` — настроить supertest с реальным Express app и тестовой PostgreSQL; перед каждым тестом создавать тестового пользователя через `registerUser`
- [x] 14.2. Тест TC-51: `POST /internal/match-result` с корректным `X-Internal-Secret` и `match_result_payload` — ответ 200; `player_stats` обновлены (kills += 5, deaths += 2, timePlayed += 300)
- [x] 14.3. Тест TC-52: `POST /internal/match-result` с `match_result_invalid_secret` — ответ 401; статистика не изменяется (deps: 14.2)
- [x] 14.4. Тест TC-53: `POST /internal/match-result` с `match_result_unknown_user` — ответ 404 с `NOT_FOUND`; статистика не изменяется
- [x] 14.5. Тест TC-56: два параллельных `POST /internal/match-result` для одного userId (`concurrent_match_results`) — оба успешны, итоговая статистика = сумма обоих (race condition отсутствует благодаря Prisma increment) (deps: 14.2)

#### TASK-15: Integration-тест rate limiting (login и register)
- **Сложность:** 3/10
- **Приоритет:** medium
- **Зависимости:** TASK-9, TASK-13
- **TC:** TC-54, TC-55
- **Источник:** SVC-3 § 5, SVC-3 § 4
- **Issue:** [#42](https://github.com/oogDZ/111/issues/42)
- **Type:** test

Подзадачи:
- [x] 15.1. Создать `src/auth/tests/integration/rateLimiter.test.ts` — 6 запросов `POST /api/v1/auth/login` с одного IP с неверными credentials (fixture `rate_limit_burst`) — все 6 возвращают 401; 7-й возвращает 429 с `RATE_LIMITED`
- [x] 15.2. Тест TC-55: аналогичный тест для `POST /api/v1/auth/register` с fixture `rate_limit_burst_register` — 7-й запрос возвращает 429 (deps: 15.1)
- [x] 15.3. Убедиться, что rate limiter сбрасывается между тест-прогонами (инициализация нового экземпляра `RateLimiterMemory` для каждого теста или мокирование времени) (deps: 15.1, 15.2)

## Системные тесты

### Инфраструктура системных тестов

#### TASK-48: E2E тест-фреймворк и docker-compose для системных тестов
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-3, TASK-5, TASK-6
- **TC:** INFRA
- **Источник:** SVC-1 § 5, SVC-2 § 5, SVC-3 § 5
- **Issue:** [#9](https://github.com/oogDZ/111/issues/9)
- **Type:** infra

Подзадачи:
- [ ] 48.1. Создать `tests/e2e/` директорию с `package.json`: зависимости `playwright@1.40+`, `@playwright/test`, `socket.io-client`; devDependencies: `typescript`, `ts-node`, `@types/node`
- [ ] 48.2. Создать `tests/e2e/playwright.config.ts` — конфигурация Playwright: baseURL из `GAME_CLIENT_URL` (default `http://localhost:5173`), timeout 30s, retries 2 при CI; reporter: `html` + `list`
- [ ] 48.3. Создать `tests/e2e/helpers/socketHelper.ts` — утилита для прямого Socket.IO подключения в тестах: `connectGuest(guestId)` → Socket.IO клиент без JWT; `connectAuthorized(jwtCookie)` → с cookie; `waitForEvent(socket, eventName, timeoutMs)` → Promise
- [ ] 48.4. Создать `tests/e2e/helpers/authHelper.ts` — HTTP-утилиты: `registerUser(username, password)` → POST /api/v1/auth/register; `loginUser(username, password)` → POST /api/v1/auth/login с возвратом Set-Cookie; `getMe(cookie)` → GET /api/v1/auth/me
- [ ] 48.5. Создать `platform/docker/docker-compose.test.yml` — конфигурация для системных тестов: сервисы postgres + auth + game-server + game-client (prod build); все healthcheck настроены; переменные окружения из `config/test/.env` (deps: 48.1)

### Задачи

#### TASK-49: E2E-тест гостевого входа и начала игры (TC-59)
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-48, TASK-33, TASK-34, TASK-43, TASK-16, TASK-22
- **TC:** TC-59
- **Источник:** SVC-1 § 4, SVC-2 § 4, INT-1
- **Issue:** [#15](https://github.com/oogDZ/111/issues/15)
- **Type:** test

Подзадачи:
- [ ] 49.1. Создать `tests/e2e/specs/guestJoin.spec.ts` — Playwright test: открыть `baseURL`, дождаться загрузки AuthScreen (`data-testid="auth-screen"`)
- [ ] 49.2. Кликнуть кнопку «Играть как гость» — дождаться ClassSelectScreen (`data-testid="class-select-screen"`) с тремя опциями (Снайпер, Танк, Штурмовик) в течение 5 секунд; fixture: `e2e_guest_join` (deps: 49.1)
- [ ] 49.3. Выбрать класс «Снайпер» → Socket.IO событие `playerJoin` отправляется; дождаться `data-testid="game-canvas"` в DOM; проверить gameStateDelta поступает (через socketHelper) в течение 3 секунд (deps: 49.2)

#### TASK-50: E2E-тест регистрации и входа (TC-60)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-48, TASK-7, TASK-8, TASK-10, TASK-43
- **TC:** TC-60
- **Источник:** SVC-3 § 4, SVC-1 § 4, INT-2
- **Issue:** [#20](https://github.com/oogDZ/111/issues/20)
- **Type:** test

Подзадачи:
- [ ] 50.1. Создать `tests/e2e/specs/registerLogin.spec.ts` — POST `/api/v1/auth/register` с fixture `e2e_register_login` через authHelper; проверить ответ 201 с `{id, username}` (deps: предыдущие подзадачи)
- [ ] 50.2. POST `/api/v1/auth/login` → ответ 200, Set-Cookie `token=<JWT>; HttpOnly`; сохранить cookie (deps: 50.1)
- [ ] 50.3. GET `/api/v1/auth/me` с cookie → ответ 200 с `{id, username, stats: {kills: 0, deaths: 0, timePlayed: 0}}`; статистика нулевая для нового аккаунта (deps: 50.2)

#### TASK-51: E2E-тест дублирующегося username (TC-61)
- **Сложность:** 3/10
- **Приоритет:** medium
- **Зависимости:** TASK-48, TASK-7, TASK-10
- **TC:** TC-61
- **Источник:** SVC-3 § 4, INT-2
- **Issue:** [#23](https://github.com/oogDZ/111/issues/23)
- **Type:** test

Подзадачи:
- [ ] 51.1. Создать `tests/e2e/specs/duplicateUsername.spec.ts` — зарегистрировать пользователя `taken_user` через authHelper; попытаться зарегистрировать второй раз с тем же username (fixture `e2e_duplicate_username`) (deps: предыдущие подзадачи)
- [ ] 51.2. Проверить ответ 409 с `{"error": {"code": "CONFLICT"}}`; в таблице `users` только одна запись для данного username (deps: 51.1)

#### TASK-52: Integration-тест rate limiting (TC-62)
- **Сложность:** 3/10
- **Приоритет:** medium
- **Зависимости:** TASK-48, TASK-9, TASK-15
- **TC:** TC-62
- **Источник:** SVC-3 § 4, SVC-3 § 5, INT-2
- **Issue:** [#28](https://github.com/oogDZ/111/issues/28)
- **Type:** test

Подзадачи:
- [ ] 52.1. Создать `tests/e2e/specs/rateLimit.spec.ts` — отправить 6 запросов `POST /api/v1/auth/login` с неверными credentials (fixture `e2e_rate_limit`) с одного IP через authHelper; проверить первые 6 возвращают 401 (deps: предыдущие подзадачи)
- [ ] 52.2. Отправить 7-й запрос — проверить ответ 429 с `{"error": {"code": "RATE_LIMITED", "message": "Too many login attempts, try again in 60s"}}` (deps: 52.1)

#### TASK-53: E2E-тест мультиплеера 2 игрока — стрельба и HP (TC-63)
- **Сложность:** 6/10
- **Приоритет:** high
- **Зависимости:** TASK-48, TASK-16, TASK-22, TASK-23, TASK-19, TASK-20
- **TC:** TC-63
- **Источник:** SVC-2 § 4, INT-1
- **Issue:** [#31](https://github.com/oogDZ/111/issues/31)
- **Type:** test

Подзадачи:
- [ ] 53.1. Создать `tests/e2e/specs/multiplayer.spec.ts` — подключить двух Socket.IO клиентов (`e2e_two_players`) через socketHelper; оба отправляют `playerJoin({class, name})` и получают `gameState` (deps: предыдущие подзадачи)
- [ ] 53.2. Игрок P1 (assault) отправляет `playerShoot` в направлении P2 (sniper, стоящего неподвижно) — через ≤ 3 тиков (150ms) P2 получает `gameStateDelta` с обновлённым HP < 100; P1 получает broadcast `playerHit` (deps: 53.1)
- [ ] 53.3. Проверить через socketHelper: `gameStateDelta` для P2 содержит `hp < 100`; broadcast достигает обоих клиентов (deps: 53.2)

#### TASK-54: E2E-тест смерти и респауна (TC-64)
- **Сложность:** 6/10
- **Приоритет:** high
- **Зависимости:** TASK-48, TASK-53, TASK-16, TASK-22, TASK-23, TASK-42
- **TC:** TC-64
- **Источник:** SVC-2 § 4, SVC-1 § 4, INT-1
- **Issue:** [#35](https://github.com/oogDZ/111/issues/35)
- **Type:** test

Подзадачи:
- [ ] 54.1. Создать `tests/e2e/specs/deathRespawn.spec.ts` — повторять `playerShoot` от P1 к P2 (fixture `e2e_death_respawn`) до получения события `playerDied`; таймаут теста 30s (deps: предыдущие подзадачи)
- [ ] 54.2. Проверить: оба клиента получили `playerDied({victimId: P2, killerId: P1})`; в браузере P2 — `data-testid="death-overlay"` отображается (через Playwright page); кнопка «Возродиться» недоступна первые 30с (deps: 54.1)
- [ ] 54.3. Эмулировать истечение 30 секунд через socketHelper fake timers; P2 отправляет `playerRespawn({class: "tank"})`; оба клиента получают `playerSpawned` с `hp: 200` (Танк) (deps: 54.2)

#### TASK-55: E2E-тест disconnect (TC-65)
- **Сложность:** 4/10
- **Приоритет:** high
- **Зависимости:** TASK-48, TASK-16, TASK-22
- **TC:** TC-65
- **Источник:** SVC-2 § 4, INT-1
- **Issue:** [#39](https://github.com/oogDZ/111/issues/39)
- **Type:** test

Подзадачи:
- [ ] 55.1. Создать `tests/e2e/specs/disconnect.spec.ts` — подключить двух гостевых клиентов (fixture `e2e_disconnect`); оба получают `gameState` и `playerSpawned` (deps: предыдущие подзадачи)
- [ ] 55.2. P2 вызывает `socket.disconnect()` после 5 секунд; P1 получает `playerLeft({playerId: P2_id})` в течение 2 секунд (deps: 55.1)
- [ ] 55.3. Проверить через socketHelper: P1 получил `playerLeft`; в gameState сервера отсутствует P2 (дополнительный клиент-наблюдатель запрашивает состояние) (deps: 55.2)

#### TASK-56: Integration-тест записи статистики (TC-66)
- **Сложность:** 5/10
- **Приоритет:** high
- **Зависимости:** TASK-48, TASK-7, TASK-10, TASK-11, TASK-24, TASK-22
- **TC:** TC-66
- **Источник:** SVC-3 § 4, SVC-2 § 4, INT-3
- **Issue:** [#43](https://github.com/oogDZ/111/issues/43)
- **Type:** test

Подзадачи:
- [ ] 56.1. Создать `tests/e2e/specs/statsRecord.spec.ts` — зарегистрировать и залогинить пользователя (fixture `e2e_stats_record`); подключить Socket.IO клиент с JWT cookie через socketHelper (deps: предыдущие подзадачи)
- [ ] 56.2. Симулировать 5 kills и 2 deaths путём отправки `POST /internal/match-result` напрямую с корректным `X-Internal-Secret` и fixture данными `{userId, kills: 5, deaths: 2, timePlayed: 300}` (deps: 56.1)
- [ ] 56.3. Вызвать `GET /api/v1/auth/me` с JWT cookie → проверить `stats.kills === 5`, `stats.deaths === 2`, `stats.timePlayed === 300` (deps: 56.2)

#### TASK-57: E2E-тест полного flow (TC-67)
- **Сложность:** 7/10
- **Приоритет:** high
- **Зависимости:** TASK-48, TASK-56, TASK-53, TASK-55
- **TC:** TC-67
- **Источник:** SVC-1 § 4, SVC-2 § 4, SVC-3 § 4, INT-1, INT-2, INT-3
- **Issue:** [#46](https://github.com/oogDZ/111/issues/46)
- **Type:** test

Подзадачи:
- [ ] 57.1. Создать `tests/e2e/specs/fullFlow.spec.ts` — зарегистрировать авторизованного игрока и гостевого оппонента (fixture `e2e_full_flow`); оба подключаются через socketHelper (deps: предыдущие подзадачи)
- [ ] 57.2. Авторизованный игрок убивает гостя (повторные `playerShoot` до `playerDied`); дождаться получения `playerDied` обоими (deps: 57.1)
- [ ] 57.3. Авторизованный игрок отключается; подождать 500ms (retry backoff); GET `/api/v1/auth/me` с JWT cookie → `stats.kills === 1`; убедиться `stats.deaths === 0` (deps: 57.2)

#### TASK-58: Load-тест 10 игроков — latency gameStateDelta (TC-68)
- **Сложность:** 6/10
- **Приоритет:** medium
- **Зависимости:** TASK-48, TASK-16, TASK-20, TASK-22
- **TC:** TC-68
- **Источник:** SVC-2 § 1, SVC-2 § 4, INT-1
- **Issue:** [#49](https://github.com/oogDZ/111/issues/49)
- **Type:** test

Подзадачи:
- [ ] 58.1. Создать `tests/load/tenPlayers.spec.ts` — подключить 10 гостевых Socket.IO клиентов одновременно через `Promise.all` (fixture `e2e_load_10_players`); каждый отправляет `playerJoin` (deps: предыдущие подзадачи)
- [ ] 58.2. Запустить игровой цикл 60 секунд: каждый клиент отправляет `playerMove` каждые 100ms; записывать timestamp получения каждого `gameStateDelta` на каждом клиенте (deps: 58.1)
- [ ] 58.3. После 60s: проверить max latency `gameStateDelta` < 100ms для всех 10 клиентов; проверить минимальный tick rate ≥ 18 tps (допустимое отклонение от 20 tps под нагрузкой) (deps: 58.2)

#### TASK-59: E2E-тест Q-способностей 3 классов (TC-69)
- **Сложность:** 6/10
- **Приоритет:** high
- **Зависимости:** TASK-48, TASK-53, TASK-16, TASK-23
- **TC:** TC-69
- **Источник:** SVC-2 § 4, INT-1
- **Issue:** [#52](https://github.com/oogDZ/111/issues/52)
- **Type:** test

Подзадачи:
- [ ] 59.1. Создать `tests/e2e/specs/abilities.spec.ts` — подключить двух клиентов (fixture `e2e_abilities`): attacker (sniper) и target (tank, hp=200) (deps: предыдущие подзадачи)
- [ ] 59.2. Снайпер отправляет `playerAbility({class: "sniper"})` → через ≤ 1 тик Танк получает `playerHit({damage: 20})`; `gameStateDelta` Танка показывает `hp === 180`; повторный `playerAbility` до истечения кулдауна (5s) игнорируется (deps: 59.1)
- [ ] 59.3. Переподключить клиентов; attacker (tank): отправить `playerAbility({class: "tank"})` — через 1 секунду (fake timers) target получает `playerHit({damage: 30})`; проверить broadcast (deps: 59.2)
- [ ] 59.4. Переподключить клиентов; attacker (assault): отправить `playerAbility({class: "assault"})` — `playerSpawned` нового положения с позицией смещённой на 150px; проверить кулдаун 3s (deps: 59.3)

#### TASK-60: E2E-тест fog of war клиентской фильтрации (TC-70)
- **Сложность:** 5/10
- **Приоритет:** medium
- **Зависимости:** TASK-48, TASK-36, TASK-40, TASK-33, TASK-34
- **TC:** TC-70
- **Источник:** SVC-1 § 4, SVC-1 § 5, INT-1
- **Issue:** [#55](https://github.com/oogDZ/111/issues/55)
- **Type:** test

Подзадачи:
- [ ] 60.1. Создать `tests/e2e/specs/fogOfWar.spec.ts` — подключить observer-клиент (fixture `e2e_fog_of_war`: `{x: 200, y: 300}`) и hidden_player (`{x: 650, y: 300}`) — стена `{x: 400, y: 200, width: 50, height: 200}` между ними (deps: предыдущие подзадачи)
- [ ] 60.2. Observer получает `gameState` с hidden_player; вычислить fog polygon через `useFogOfWar().computeFogPolygon(observerPos, walls, mapSize)`; проверить, что точка `{x: 650, y: 300}` не входит в полигон видимости (deps: 60.1)
- [ ] 60.3. Hidden player перемещается на позицию `{x: 350, y: 300}` (по другую сторону стены, видимую observer-у); повторно вычислить fog polygon; проверить `{x: 350, y: 300}` входит в полигон (deps: 60.2)

## Кросс-сервисные зависимости

| Зависимость | Блокирует | Причина |
|-------------|-----------|---------|
| TASK-1 (инфра) | Все per-service TASK | Монорепо структура и tsconfig.base.json необходимы до старта любого сервиса |
| TASK-2 (инфра) | TASK-N game-server (Socket.IO handlers) | Shared-типы `@shared/game` используются в `src/game-server/types/game.ts` |
| TASK-2 (инфра) | TASK-N game-client (Socket.IO client) | Shared-типы `@shared/game` используются в `src/game-client/types/game.ts` |
| TASK-3 (инфра) | TASK-13 (auth integration register/login) | docker-compose необходим для запуска PostgreSQL в integration-тестах auth |
| TASK-3 (инфра) | TASK-14 (auth integration match-result) | docker-compose необходим для PostgreSQL в тестах match-result |
| TASK-3 (инфра) | TASK-N game-server (integration-тесты, INT-3) | docker-compose необходим для запуска auth в integration-тестах game-server |
| TASK-5 (инфра) | TASK-6 (инфра) | Dockerfile каждого сервиса необходим для сборки в CI |
| TASK-7 (auth init) | TASK-21 (game-server jwtVerify) | Prisma schema + JWT_SECRET shared secret определяются в auth; game-server использует тот же JWT_SECRET из ENV для jwtVerify.ts (INT-3) |
| TASK-10 (auth authService) | TASK-31 (game-server disconnect integration) | auth должен быть реализован и запущен до integration-тестов game-server, которые проверяют JWT из httpOnly cookie (TC-20, INT-2) |
| TASK-2 (инфра shared-типы) | TASK-17 (game-server GameState) | GameState использует `Player`, `PlayerDelta`, `Projectile`, `Wall`, `LeaderboardEntry` из `@shared/game` |
| TASK-2 (инфра shared-типы) | TASK-19 (game-server PhysicsEngine) | PhysicsEngine работает с типами `Projectile`, `Wall` из `@shared/game` |
| TASK-3 (инфра docker-compose) | TASK-31 (game-server disconnect integration) | docker-compose необходим для запуска auth в integration-тестах game-server (TC-34, TC-35, INT-3) |
| TASK-16 (game-server init) | TASK-N game-client (Socket.IO client) | game-server должен быть реализован до integration-тестов game-client, использующих Socket.IO соединение (INT-1) |
| TASK-2 (инфра shared-типы) | TASK-33 (game-client init) | game-client tsconfig использует path alias `@shared/game` из tsconfig.base.json; `src/game-client/types/game.ts` импортирует из `@shared/game` |
| TASK-2 (инфра shared-типы) | TASK-34 (game-client stores, useSocket) | gameStore и useSocket используют типы `Player`, `Projectile`, `Wall`, `LeaderboardEntry` из `@shared/game` |
| TASK-16 (game-server init) | TASK-47 (game-client integration) | integration-тест гостевого подключения поднимает game-server Socket.IO в памяти (INT-1) |
| TASK-22 (game-server connectionHandler) | TASK-47 (game-client integration) | integration-тест TC-2/TC-3 требует connectionHandler для обработки подключения и отправки `gameState` |
| TASK-10 (auth authService) | TASK-44 (game-client unit-тесты) | unit-тесты game-client не зависят от auth напрямую; зависимость только через integration-тест (TASK-47) |
| TASK-3 (docker-compose) | TASK-48 (e2e infra) | docker-compose.test.yml для системных тестов базируется на конфигурации из TASK-3 |
| TASK-5 (Dockerfile) | TASK-48 (e2e infra) | docker-compose.test.yml использует Docker-образы каждого сервиса (prod build) |
| TASK-6 (CI pipeline) | TASK-48 (e2e infra) | CI pipeline запускает e2e-тесты после сборки образов (job e2e-tests зависит от job build) |
| TASK-48 (e2e infra) | TASK-49..TASK-60 (все системные тесты) | все системные тесты используют e2e helpers и docker-compose.test.yml |
| TASK-16 (game-server init) | TASK-49, TASK-53, TASK-54, TASK-55, TASK-58 | системные тесты требуют запущенного game-server Socket.IO |
| TASK-22 (game-server connectionHandler) | TASK-49, TASK-53, TASK-54, TASK-55, TASK-56 | системные тесты требуют connectionHandler для обработки gameState/playerSpawned |
| TASK-23 (game-server inputHandler) | TASK-53, TASK-54, TASK-59 | системные тесты стрельбы и способностей требуют inputHandler |
| TASK-7 (auth init, Prisma) | TASK-50, TASK-51, TASK-52, TASK-56, TASK-57 | системные тесты auth требуют инициализированной Prisma schema и PostgreSQL |
| TASK-10 (auth authService) | TASK-50, TASK-56, TASK-57 | системные тесты регистрации/входа/статистики требуют authService |
| TASK-11 (auth statsService) | TASK-56, TASK-57 | запись статистики через match-result требует statsService |
| TASK-24 (game-server authService) | TASK-56, TASK-57 | системный тест записи статистики проверяет HTTP-вызов к auth от game-server |
| TASK-36 (game-client useFogOfWar) | TASK-60 (fog of war e2e) | e2e fog of war тест использует useFogOfWar.computeFogPolygon напрямую |
| TASK-40 (game-client FogOfWar.vue) | TASK-60 (fog of war e2e) | e2e fog of war тест верифицирует клиентский FogOfWar overlay |

## Маппинг GitHub Issues

| Элемент | Маппинг |
|---------|---------|
| TASK-N | → Issue title |
| Подзадачи | → Чек-лист в Issue body |
| Приоритет | → Label `priority/{value}` |
| Зависимости | → "Blocked by #N" в Issue body |
| TC | → Ссылка на TC-N в Issue body |
| Milestone | → Milestone из frontmatter Discussion |

## Блоки выполнения

| BLOCK | Задачи | Сервисы | Зависимости | Wave |
|-------|--------|---------|-------------|------|
| BLOCK-1 | TASK-1 | инфра | — | 0 |
| BLOCK-2 | TASK-2 | инфра | BLOCK-1 | 1 |
| BLOCK-3 | TASK-3 | инфра | BLOCK-1 | 1 |
| BLOCK-4 | TASK-4 | инфра | BLOCK-3 | 1 |
| BLOCK-5 | TASK-5 | инфра | BLOCK-1, BLOCK-2 | 1 |
| BLOCK-6 | TASK-6 | инфра | BLOCK-3, BLOCK-4, BLOCK-5 | 1 |
| BLOCK-7 | TASK-7 | SVC-3: auth | BLOCK-1 | 1 |
| BLOCK-8 | TASK-8, TASK-9 | SVC-3: auth | BLOCK-7 | 2 |
| BLOCK-9 | TASK-10 | SVC-3: auth | BLOCK-7, BLOCK-8 | 3 |
| BLOCK-10 | TASK-11 | SVC-3: auth | BLOCK-7, BLOCK-8 | 3 |
| BLOCK-11 | TASK-12 | SVC-3: auth | BLOCK-9 | 4 |
| BLOCK-12 | TASK-13, TASK-14 | SVC-3: auth | BLOCK-9, BLOCK-10, BLOCK-3 | 4 |
| BLOCK-13 | TASK-15 | SVC-3: auth | BLOCK-11, BLOCK-12 | 5 |
| BLOCK-14 | TASK-16 | SVC-2: game-server | BLOCK-1, BLOCK-2 | 2 |
| BLOCK-15 | TASK-17 | SVC-2: game-server | BLOCK-14, BLOCK-2 | 3 |
| BLOCK-16 | TASK-18 | SVC-2: game-server | BLOCK-14 | 3 |
| BLOCK-17 | TASK-19 | SVC-2: game-server | BLOCK-15, BLOCK-16 | 4 |
| BLOCK-18 | TASK-20 | SVC-2: game-server | BLOCK-15, BLOCK-17 | 5 |
| BLOCK-19 | TASK-21 | SVC-2: game-server | BLOCK-14, BLOCK-7 | 3 |
| BLOCK-20 | TASK-22 | SVC-2: game-server | BLOCK-15, BLOCK-16, BLOCK-19 | 5 |
| BLOCK-21 | TASK-23 | SVC-2: game-server | BLOCK-17, BLOCK-20 | 6 |
| BLOCK-22 | TASK-24 | SVC-2: game-server | BLOCK-14 | 3 |
| BLOCK-23 | TASK-25 | SVC-2: game-server | BLOCK-17 | 5 |
| BLOCK-24 | TASK-26 | SVC-2: game-server | BLOCK-15 | 4 |
| BLOCK-25 | TASK-27 | SVC-2: game-server | BLOCK-19, BLOCK-16 | 4 |
| BLOCK-26 | TASK-28 | SVC-2: game-server | BLOCK-18, BLOCK-21 | 7 |
| BLOCK-27 | TASK-29 | SVC-2: game-server | BLOCK-18, BLOCK-20 | 6 |
| BLOCK-28 | TASK-30 | SVC-2: game-server | BLOCK-17, BLOCK-18, BLOCK-20, BLOCK-21 | 7 |
| BLOCK-29 | TASK-31 | SVC-2: game-server | BLOCK-22, BLOCK-20, BLOCK-3 | 6 |
| BLOCK-30 | TASK-32 | SVC-2: game-server | BLOCK-18, BLOCK-28 | 8 |
| BLOCK-31 | TASK-33 | SVC-1: game-client | BLOCK-1, BLOCK-2 | 2 |
| BLOCK-32 | TASK-34 | SVC-1: game-client | BLOCK-31, BLOCK-2 | 3 |
| BLOCK-33 | TASK-35 | SVC-1: game-client | BLOCK-32 | 4 |
| BLOCK-34 | TASK-36 | SVC-1: game-client | BLOCK-32 | 4 |
| BLOCK-35 | TASK-37 | SVC-1: game-client | BLOCK-32, BLOCK-34 | 5 |
| BLOCK-36 | TASK-38 | SVC-1: game-client | BLOCK-35 | 6 |
| BLOCK-37 | TASK-39 | SVC-1: game-client | BLOCK-35 | 6 |
| BLOCK-38 | TASK-40 | SVC-1: game-client | BLOCK-35, BLOCK-34 | 6 |
| BLOCK-39 | TASK-41 | SVC-1: game-client | BLOCK-32, BLOCK-33 | 5 |
| BLOCK-40 | TASK-42 | SVC-1: game-client | BLOCK-32 | 4 |
| BLOCK-41 | TASK-43 | SVC-1: game-client | BLOCK-31, BLOCK-32 | 4 |
| BLOCK-42 | TASK-44 | SVC-1: game-client | BLOCK-32, BLOCK-33, BLOCK-34, BLOCK-35, BLOCK-39 | 6 |
| BLOCK-43 | TASK-45 | SVC-1: game-client | BLOCK-32, BLOCK-36, BLOCK-40 | 7 |
| BLOCK-44 | TASK-46 | SVC-1: game-client | BLOCK-35 | 6 |
| BLOCK-45 | TASK-47 | SVC-1: game-client | BLOCK-32, BLOCK-41, BLOCK-14, BLOCK-20 | 6 |
| BLOCK-46 | TASK-48 | системные тесты (инфра) | BLOCK-3, BLOCK-5, BLOCK-6 | 1 |
| BLOCK-47 | TASK-49 | SVC-1, SVC-2 (e2e) | BLOCK-46, BLOCK-31, BLOCK-32, BLOCK-41, BLOCK-14, BLOCK-20 | 7 |
| BLOCK-48 | TASK-50 | SVC-3, SVC-1 (e2e) | BLOCK-46, BLOCK-7, BLOCK-9, BLOCK-41 | 5 |
| BLOCK-49 | TASK-51 | SVC-3 (e2e) | BLOCK-46, BLOCK-7, BLOCK-9 | 5 |
| BLOCK-50 | TASK-52 | SVC-3 (integration) | BLOCK-46, BLOCK-8, BLOCK-13 | 6 |
| BLOCK-51 | TASK-53 | SVC-2 (e2e) | BLOCK-46, BLOCK-14, BLOCK-20, BLOCK-21, BLOCK-17, BLOCK-18 | 8 |
| BLOCK-52 | TASK-54 | SVC-2, SVC-1 (e2e) | BLOCK-46, BLOCK-51, BLOCK-40 | 9 |
| BLOCK-53 | TASK-55 | SVC-2 (e2e) | BLOCK-46, BLOCK-14, BLOCK-20 | 7 |
| BLOCK-54 | TASK-56 | SVC-3, SVC-2 (integration) | BLOCK-46, BLOCK-7, BLOCK-9, BLOCK-10, BLOCK-22, BLOCK-20 | 7 |
| BLOCK-55 | TASK-57 | SVC-1, SVC-2, SVC-3 (e2e) | BLOCK-46, BLOCK-54, BLOCK-51, BLOCK-53 | 10 |
| BLOCK-56 | TASK-58 | SVC-2 (load) | BLOCK-46, BLOCK-14, BLOCK-18, BLOCK-20 | 7 |
| BLOCK-57 | TASK-59 | SVC-2 (e2e) | BLOCK-46, BLOCK-51, BLOCK-21 | 9 |
| BLOCK-58 | TASK-60 | SVC-1 (e2e) | BLOCK-46, BLOCK-34, BLOCK-38, BLOCK-31, BLOCK-32 | 7 |

## Предложения

_Все предложения обработаны._

## Отвергнутые предложения

| ID | Предложение | Причина отклонения |
|----|-------------|-------------------|
| PROP-2 | INFRA-блоки в wave 2-4 вместо 0-1 | Обусловлено цепочкой зависимостей, корректно |
