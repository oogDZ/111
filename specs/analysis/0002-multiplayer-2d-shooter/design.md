---
description: Многопользовательский 2D top-down шутер — браузерная аркада с тремя классами (Снайпер, Танк, Штурмовик), fog of war, реалтайм мультиплеером через Socket.IO, визуальными эффектами и базовыми аккаунтами. — проектирование распределения ответственностей между сервисами.
standard: specs/.instructions/analysis/design/standard-design.md
standard-version: v2.1
index: specs/analysis/README.md
parent: discussion.md
children: []
status: RUNNING
milestone: v0.1.0
docs-synced: true
---

# 0002: Multiplayer 2d shooter — Design

## Резюме

Проект создаётся с нуля. Три новых сервиса: **game-client** (браузерный Vue 3 клиент), **game-server** (Node.js + Socket.IO сервер реалтайм-игры), **auth** (Node.js REST API для аккаунтов и статистики).

Ключевые архитектурные решения:
- Реалтайм-синхронизация через Socket.IO (WebSocket): game-client ↔ game-server. Серверная авторитетная модель — коллизии и урон валидируются на сервере (REQ-8). Tick loop фиксированный на сервере (цель: 20–30 tps).
- Fog of war вычисляется на клиенте через ray-casting (клиентская оптимизация). Сервер передаёт полное состояние видимых игроков, клиент фильтрует по локальному полигону видимости.
- Гостевой режим без регистрации (анонимный session ID), статистика для зарегистрированных игроков в PostgreSQL. Auth — REST API с JWT в httpOnly cookie, stateless.
- Многослойный рендеринг: Canvas (behind) + SVG + Canvas (front) — как в референсе calmnad.club/oog/game/.

Планируется: **3 INT-блока** (game-client ↔ game-server via Socket.IO, game-client ↔ auth via REST, game-server уведомляет auth о завершении матча). **7–10 системных тест-сценариев** (STS): e2e мультиплеер, авторизация + сессия, fog of war корректность, производительность при 10 игроках.

## Выбор технологий

### Frontend Framework (scope: game-client)

| Критерий | Vue 3 + Vite | React + Vite | Svelte + Vite |
|----------|-------------|-------------|---------------|
| (1) Соответствие задаче | ★★★★★ (5) — Composition API идеален для игрового состояния, референс на Vue 3 | ★★★★☆ (4) — подходит, но более многословен для реактивного игрового состояния | ★★★★☆ (4) — компактен, но меньше экосистемы для игровых паттернов |
| (2) Экосистема | ★★★★☆ (4) — Pinia, Vue Router, богатый ecosystem | ★★★★★ (5) — самый широкий ecosystem в frontend | ★★★☆☆ (3) — растущий, но меньше готовых решений |
| (3) Производительность | ★★★★★ (5) — минимальный overhead, отличный runtime | ★★★★☆ (4) — Virtual DOM overhead незначителен для 60fps | ★★★★★ (5) — компиляция в чистый JS, минимальный runtime |
| (4) DX | ★★★★★ (5) — SFC, Vite HMR, TypeScript из коробки | ★★★★☆ (4) — JSX, отличный tooling, но verbose | ★★★★☆ (4) — интуитивный синтаксис, но нестандартный |
| (5) Качество кода LLM | ★★★★☆ (4) — хорошее покрытие Vue 3 Composition API | ★★★★★ (5) — лучшее покрытие, максимум примеров | ★★★☆☆ (3) — достаточное, но меньше специфичных паттернов |
| (6) Покрытие в обучении LLM | ★★★★☆ (4) — широкое, особенно Vue 3 | ★★★★★ (5) — доминирует в обучающих данных | ★★★☆☆ (3) — растёт, но ограниченно |
| (7) Долгосрочная поддержка | ★★★★★ (5) — активная разработка, Evan You, стабильный | ★★★★★ (5) — Meta, massive community | ★★★★☆ (4) — активен, но меньше корпоративного backing |
| **Итого** | **33** | **33** | **28** |

**Рекомендация:** Vue 3 + Vite — паритет с React по сумме, но прямое соответствие референсу (calmnad.club/oog/game/) снижает риски при реализации игровой логики.

**Выбрано:** Vue 3 + Vite (Composition API)

---

### Server Runtime (scope: game-server, auth)

| Критерий | TypeScript/Node.js | Python/FastAPI | Go |
|----------|-------------------|---------------|----|
| (1) Соответствие задаче | ★★★★★ (5) — Socket.IO родной для Node.js, богатая экосистема игровых серверов | ★★★☆☆ (3) — asyncio подходит, но Socket.IO менее зрелый в Python | ★★★★☆ (4) — высокая производительность, но Socket.IO библиотеки менее зрелые |
| (2) Экосистема | ★★★★★ (5) — socket.io, express, prisma, jest — всё есть | ★★★★☆ (4) — богатая, но разрыв с JS-экосистемой для realtime | ★★★☆☆ (3) — растёт, но меньше готовых решений для realtime-игр |
| (3) Производительность | ★★★★☆ (4) — event loop подходит для I/O-bound realtime | ★★★☆☆ (3) — GIL ограничивает CPU-bound операции | ★★★★★ (5) — нативная производительность |
| (4) DX | ★★★★★ (5) — общий язык с клиентом, shared типы | ★★★★☆ (4) — отличный, но другой язык от клиента | ★★★☆☆ (3) — строгий, но high entry barrier |
| (5) Качество кода LLM | ★★★★★ (5) — TypeScript/Node.js с Socket.IO — отлично | ★★★★☆ (4) — Python отличное, Socket.IO менее | ★★★☆☆ (3) — умеренное для realtime-специфики |
| (6) Покрытие в обучении LLM | ★★★★★ (5) — доминирует в обучающих данных | ★★★★★ (5) — Python широко представлен | ★★★★☆ (4) — хорошее, но меньше для игровых сценариев |
| (7) Долгосрочная поддержка | ★★★★★ (5) — Node.js LTS, активная разработка | ★★★★★ (5) — активная разработка | ★★★★★ (5) — Google, стабильный |
| **Итого** | **34** | **30** | **29** |

**Рекомендация:** TypeScript/Node.js — максимальный итог, общий язык с клиентом позволяет переиспользовать типы между game-client и game-server (shared типы игровых событий), Socket.IO является родным решением.

**Выбрано:** TypeScript/Node.js (для game-server и auth)

---

### Database (scope: auth)

| Критерий | PostgreSQL | MongoDB | SQLite |
|----------|-----------|---------|--------|
| (1) Соответствие задаче | ★★★★★ (5) — реляционная структура (users, stats) идеально подходит | ★★★☆☆ (3) — избыточен для простой структуры аккаунтов | ★★★☆☆ (3) — подходит для малого числа игроков, но не production-grade |
| (2) Экосистема | ★★★★★ (5) — Prisma, pg, node-postgres — богатая для Node.js | ★★★★☆ (4) — Mongoose, хорошая поддержка Node.js | ★★★☆☆ (3) — better-sqlite3, ограниченный concurrency |
| (3) Производительность | ★★★★★ (5) — ACID, индексы, оптимизатор запросов | ★★★★☆ (4) — хорошая для документного доступа | ★★★☆☆ (3) — write lock ограничивает concurrent users |
| (4) DX | ★★★★☆ (4) — SQL + Prisma = отличный developer experience | ★★★★☆ (4) — гибкая схема, простое начало | ★★★★☆ (4) — простая настройка, нет инфраструктуры |
| (5) Качество кода LLM | ★★★★★ (5) — отличные паттерны для Prisma + PostgreSQL | ★★★★☆ (4) — хорошие паттерны Mongoose | ★★★☆☆ (3) — базовые паттерны |
| (6) Покрытие в обучении LLM | ★★★★★ (5) — доминирует для RDBMS | ★★★★☆ (4) — хорошее | ★★★★☆ (4) — хорошее |
| (7) Долгосрочная поддержка | ★★★★★ (5) — 30+ лет, PostgreSQL Global Development Group | ★★★★☆ (4) — MongoDB Inc, активная разработка | ★★★☆☆ (3) — не подходит для multi-user production |
| **Итого** | **34** | **28** | **24** |

**Рекомендация:** PostgreSQL — максимальный итог, стандарт проекта (standard-postgresql.md), ACID для статистики.

**Выбрано:** PostgreSQL 16

---

### ORM / Database Access (scope: auth)

| Критерий | Prisma ORM | Drizzle ORM | node-postgres (raw SQL) |
|----------|-----------|-------------|------------------------|
| (1) Соответствие задаче | ★★★★★ (5) — type-safe клиент, schema-first, миграции | ★★★★☆ (4) — SQL-like синтаксис, type-safe | ★★★☆☆ (3) — полный контроль, но boilerplate |
| (2) Экосистема | ★★★★★ (5) — Prisma Studio, богатая документация, активное сообщество | ★★★☆☆ (3) — растущий, меньше сторонних интеграций | ★★★★☆ (4) — зрелый, максимальная совместимость |
| (3) Производительность | ★★★★☆ (4) — небольшой overhead генерации запросов | ★★★★★ (5) — SQL-first, минимальный overhead | ★★★★★ (5) — прямые запросы, максимум |
| (4) DX | ★★★★★ (5) — отличный TypeScript autocomplete, schema migrations | ★★★★☆ (4) — хороший TypeScript, но менее зрелый tooling | ★★★☆☆ (3) — много ручного кода |
| (5) Качество кода LLM | ★★★★★ (5) — отличное покрытие Prisma паттернов | ★★★☆☆ (3) — умеренное, относительно новый | ★★★★☆ (4) — хорошее, классические паттерны |
| (6) Покрытие в обучении LLM | ★★★★★ (5) — широко представлен в обучающих данных | ★★★☆☆ (3) — ограниченное (2022-2023 рост) | ★★★★☆ (4) — хорошее |
| (7) Долгосрочная поддержка | ★★★★★ (5) — Prisma Inc, активная разработка, v5+ | ★★★★☆ (4) — активный рост, но меньше корпоративного backing | ★★★★★ (5) — стабильный, базовая зависимость |
| **Итого** | **34** | **26** | **30** |

**Рекомендация:** Prisma ORM — максимальный итог, type-safe TypeScript клиент, schema-first миграции, отличный DX для Node.js + PostgreSQL стека.

**Выбрано:** Prisma ORM

---

### Realtime Transport (scope: game-client ↔ game-server)

Socket.IO — безальтернативна. Указана в Discussion как референсное решение (calmnad.club/oog/game/ использует Socket.IO). Предоставляет WebSocket с fallback, rooms, автоматический reconnect, бинарные сообщения. Альтернативы (ws, uWebSockets.js) требуют реализации этих механизмов вручную.

**Выбрано:** Socket.IO v4 (TypeScript-first)

---

### HTTP Framework (scope: auth)

Express.js — безальтернативен в рамках Node.js стека для простого REST API. Минимальный overhead, богатая экосистема middleware (helmet, rate-limiter-flexible, cookie-parser), зрелый TypeScript support. Fastify — альтернатива с лучшей производительностью, но избыточен для auth-сервиса с небольшим числом эндпоинтов.

**Выбрано:** Express.js v4 + TypeScript

---

### Auth Mechanism (scope: auth ↔ game-client)

JWT + httpOnly cookie — указано в Discussion. Stateless: auth-сервис не хранит сессии. game-server валидирует JWT самостоятельно (верификация подписи без запроса к auth при каждом событии Socket.IO). httpOnly cookie защищает от XSS-атак на токен.

**Выбрано:** JWT (jsonwebtoken) + httpOnly cookie

## SVC-1: game-client

**Тип:** новый — браузерный клиент игры. Отвечает за весь пользовательский интерфейс: многослойный рендеринг (Canvas behind + SVG + Canvas front), управление персонажем (WASD + мышь), отображение fog of war через локальный ray-casting, HUD с leaderboard и кулдаунами способностей, экраны авторизации/регистрации, полноэкранный режим. Получает игровое состояние от game-server через Socket.IO и отправляет события действий игрока; взаимодействует с auth-сервисом через REST API. Стек: Vue 3 (Composition API) + Vite, TypeScript, Socket.IO client v4, Canvas API, SVG. **Решение:** добавлен (новый сервис).

### 1. Назначение

ADDED: game-client — новый сервис, реализующий весь браузерный клиент игры. Зона ответственности: рендеринг игрового состояния (позиции игроков, снаряды, стены, HP-бары) через трёхслойную систему (Canvas behind + SVG + Canvas front), обработка пользовательского ввода (WASD движение, ЛКМ стрельба, ПКМ прицеливание Снайпера, Q способность, Fullscreen), клиентский ray-casting для fog of war, интерполяция позиций между тиками сервера, UI экранов (выбор класса, смерть/респаун, HUD с leaderboard), форм авторизации и регистрации.

### 2. API контракты

- **ADDED:** Socket.IO client: подключение к game-server, отправка событий `playerMove`, `playerShoot`, `playerAbility`, `playerJoin`, `playerRespawn` — см. [INT-1](#int-1-игровой-реалтайм-game-client--game-server)
- **ADDED:** `POST /api/v1/auth/register` — регистрация нового пользователя — см. [INT-2](#int-2-аутентификация-game-client--auth)
- **ADDED:** `POST /api/v1/auth/login` — вход по логину/паролю — см. [INT-2](#int-2-аутентификация-game-client--auth)
- **ADDED:** `POST /api/v1/auth/logout` — выход, очистка cookie — см. [INT-2](#int-2-аутентификация-game-client--auth)
- **ADDED:** `GET /api/v1/auth/me` — получение профиля и статистики текущего пользователя — см. [INT-2](#int-2-аутентификация-game-client--auth)

### 3. Data Model

_Нет изменений в Data Model._ (game-client — браузерный клиент, не хранит данные на сервере; состояние сессии хранится в памяти Vue-приложения)

### 4. Потоки

- **ADDED:** Поток «Гостевой вход и начало игры»:
  1. Игрок открывает страницу — Vue-приложение инициализируется, генерируется анонимный `guestId` (UUID)
  2. Отображается экран выбора: «Войти», «Зарегистрироваться», «Играть как гость»
  3. Игрок нажимает «Играть как гость» — Socket.IO клиент подключается к game-server с `guestId`
  4. game-server отвечает событием `gameState` с текущим состоянием — клиент переходит к экрану выбора класса
  5. Игрок выбирает класс → отправляет `playerJoin({class, name})` — начинается рендеринг

- **ADDED:** Поток «Игровой цикл (рендеринг)»:
  1. requestAnimationFrame loop (цель 60 fps)
  2. Получение `gameStateDelta` от game-server — обновление локального состояния в Pinia store
  3. Интерполяция позиций игроков между тиками (client-side prediction)
  4. Вычисление fog of war: ray-casting от позиции игрока до вершин стен → полигон видимости
  5. Рендеринг Canvas behind (трейлы снарядов) → SVG (объекты, стены, HP-бары) → Canvas front (частицы, эффекты, leaderboard)

- **ADDED:** Поток «Авторизация»:
  1. Игрок заполняет форму входа/регистрации
  2. `POST /api/v1/auth/login` или `POST /api/v1/auth/register` → JWT устанавливается в httpOnly cookie сервером
  3. Клиент получает профиль `GET /api/v1/auth/me` — сохраняет в Pinia (имя, статистика)
  4. Socket.IO подключается к game-server — сервер извлекает JWT из cookie и валидирует

- **ADDED:** Поток «Смерть и респаун»:
  1. game-server отправляет `playerDead({playerId, killerId})` — клиент воспроизводит death-эффект
  2. Отображается overlay с таймером 30 секунд
  3. По истечении таймера активируется кнопка «Возродиться» с выбором класса
  4. Игрок выбирает класс → `playerRespawn({class})` → game-server подтверждает `playerSpawned`

### 5. Code Map

#### Tech Stack

| Технология | Версия | Назначение |
|-----------|--------|-----------|
| Vue 3 | 3 | UI-фреймворк, Composition API (см. [Выбор технологий](#выбор-технологий)) |
| Vite | 5 | Сборщик, dev-сервер, HMR |
| TypeScript | 5 | Типизация |
| Pinia | 2 | State management (игровое состояние, auth) |
| Socket.IO client | 4 | WebSocket-транспорт к game-server |
| Canvas API | — | Рендеринг трейлов и эффектов (behind/front слои) |

- **ADDED:** `src/game-client/index.html` — точка входа HTML
- **ADDED:** `src/game-client/vite.config.ts` — конфигурация Vite (proxy на auth и game-server)
- **ADDED:** `src/game-client/tsconfig.json` — TypeScript конфигурация
- **ADDED:** `src/game-client/app/main.ts` — инициализация Vue, Pinia, Router
- **ADDED:** `src/game-client/app/App.vue` — корневой компонент, роутинг между экранами
- **ADDED:** `src/game-client/components/game/GameCanvas.vue` — три слоя рендеринга (canvas-behind, svg-layer, canvas-front)
- **ADDED:** `src/game-client/components/game/SvgLayer.vue` — SVG-рендеринг игроков, стен, снарядов, HP-баров
- **ADDED:** `src/game-client/components/game/CanvasBehind.vue` — Canvas-рендеринг трейлов снарядов
- **ADDED:** `src/game-client/components/game/CanvasFront.vue` — Canvas-рендеринг частиц, эффектов, leaderboard
- **ADDED:** `src/game-client/components/game/FogOfWar.vue` — overlay fog of war (SVG clipPath или Canvas mask)
- **ADDED:** `src/game-client/components/game/HUD.vue` — кулдауны способностей, кнопка fullscreen
- **ADDED:** `src/game-client/components/ui/ClassSelectScreen.vue` — экран выбора класса
- **ADDED:** `src/game-client/components/ui/DeathOverlay.vue` — overlay смерти с таймером и выбором класса
- **ADDED:** `src/game-client/components/ui/AuthScreen.vue` — формы входа и регистрации
- **ADDED:** `src/game-client/stores/gameStore.ts` — Pinia store: игровое состояние (игроки, снаряды, leaderboard)
- **ADDED:** `src/game-client/stores/authStore.ts` — Pinia store: auth (профиль, статус, guestId)
- **ADDED:** `src/game-client/composables/useSocket.ts` — Socket.IO клиент, подписки на события
- **ADDED:** `src/game-client/composables/useGameInput.ts` — обработка WASD + мышь + Q
- **ADDED:** `src/game-client/composables/useFogOfWar.ts` — ray-casting алгоритм для fog of war
- **ADDED:** `src/game-client/composables/useRenderer.ts` — requestAnimationFrame loop, интерполяция
- **ADDED:** `src/game-client/services/authApi.ts` — HTTP-клиент для auth REST API (fetch)
- **ADDED:** `src/game-client/types/game.ts` — shared-типы игровых событий (используются совместно с game-server)

### 6. Зависимости

- **ADDED:** Потребляет (Socket.IO): game-server → INT-1 (игровое состояние, тики, события)
- **ADDED:** Потребляет (REST): auth → INT-2 (логин, регистрация, профиль, logout)
- **ADDED:** Shared (`src/game-client/types/game.ts`): типы игровых событий Socket.IO — переиспользуются в game-server; scope = shared (монорепо, импортируется напрямую через TypeScript path alias `@shared/game`)

### 7. Доменная модель

- **ADDED:** Агрегат `GameSession` — локальный (in-memory) снимок игрового состояния: коллекция `Player[]`, `Projectile[]`, `Wall[]`, `LeaderboardEntry[]`
- **ADDED:** Агрегат `LocalPlayer` — текущий игрок: позиция, HP, класс, кулдауны способностей, статус (alive/dead/spectating)
- **ADDED:** Событие `PlayerMoved` — клиентское событие ввода: `{playerId, x, y, angle}`
- **ADDED:** Событие `PlayerShot` — `{playerId, x, y, angle, type: "normal" | "sniper"}`
- **ADDED:** Событие `PlayerAbilityUsed` — `{playerId, class: "sniper"|"tank"|"assault", abilityType}`
- **ADDED:** Событие `PlayerDied` — получено от сервера: `{playerId, killerId}`
- **ADDED:** Событие `PlayerRespawned` — получено от сервера: `{playerId, class, x, y, hp}`
- **ADDED:** Значение `FogPolygon` — массив вершин видимого полигона, пересчитывается каждый кадр

### 8. Границы автономии LLM

| Область | Уровень | Примечание |
|---------|---------|------------|
| Рендеринг Canvas/SVG (трейлы, частицы, эффекты) | Свободно | Визуальные детали на усмотрение разработчика |
| WASD + mouse обработка ввода | Свободно | Стандартные браузерные события |
| Vue-компоненты UI (экраны, HUD) | Свободно | Верстка и стили — свободно |
| Интерполяция позиций между тиками | Свободно | Клиентская оптимизация |
| Алгоритм ray-casting (fog of war) | Флаг | Изменение алгоритма влияет на визуальное соответствие требованию REQ-7 |
| Типы игровых событий Socket.IO (game.ts) | Флаг | Shared-типы, изменение затрагивает game-server |
| Логика кулдаунов на клиенте | Флаг | Дублирует серверные кулдауны — расхождение = CONFLICT |
| Отправка событий без подтверждения сервера | CONFLICT | Нельзя засчитывать урон или смерть на клиенте без подтверждения |
| Хранение JWT в localStorage | CONFLICT | Требование REQ-24, безопасность: только httpOnly cookie |

### 9. Решения по реализации

- **Fog of war — клиентский ray-casting, не серверный:** Вычисление fog of war происходит на клиенте (useFogOfWar.ts), а не на сервере. Сервер передаёт полное состояние всех игроков в зоне видимости карты — клиент сам отфильтровывает невидимых. WHY: серверный fog of war потребовал бы per-player фильтрацию состояния на каждом тике (сложность O(players²)), увеличил бы сетевой трафик и задержку. Клиентский ray-casting масштабируется независимо от числа игроков и соответствует референсу (calmnad.club/oog/game/).

- **Трёхслойный рендеринг Canvas+SVG+Canvas, а не чистый Canvas:** Использование SVG для игровых объектов (игроки, стены, снаряды) и двух Canvas для эффектов. WHY: SVG позволяет использовать DOM для хитбоксов и удобного позиционирования объектов, Canvas — для высокочастотных визуальных эффектов (трейлы, частицы) без перерисовки DOM. Соответствует архитектуре референса.

- **Pinia для игрового состояния, а не useRef / reactive напрямую:** Всё игровое состояние (позиции, HP, снаряды, leaderboard) хранится в Pinia store. WHY: Pinia обеспечивает DevTools интеграцию для отладки игрового состояния, типобезопасность, и предсказуемый поток данных. Альтернатива — локальный reactive() в composable — теряет инструменты отладки.

- **fetch, а не axios для auth REST API:** authApi.ts использует нативный fetch. WHY: количество REST-запросов к auth минимально (login/register/me/logout) — подключение axios избыточно (добавляет ~14KB к бандлу). fetch + TypeScript-обёртка достаточны.

- **guestId генерируется на клиенте (crypto.randomUUID):** Анонимный идентификатор гостя генерируется браузером без обращения к серверу. WHY: уменьшает round-trip при старте, auth-сервис не нужен для гостевого режима. guestId живёт только в sessionStorage (не в localStorage) — очищается при закрытии вкладки (REQ-13).

## SVC-2: game-server

**Тип:** новый — авторитетный сервер реалтайм-игры. Отвечает за управление игровым состоянием (позиции игроков, HP, снаряды, кулдауны), серверный tick loop (20–30 tps), валидацию коллизий снарядов с игроками и стенами, обработку событий стрельбы и способностей, spawn/respawn логику, leaderboard по kills за сессию, управление подключениями игроков (join/leave). Принимает события от клиентов через Socket.IO и бродкастит обновлённое состояние всем подключённым клиентам. Стек: TypeScript/Node.js, Socket.IO server v4. **Решение:** добавлен (новый сервис).

### 1. Назначение

ADDED: game-server — новый авторитетный сервер реалтайм-игры. Зона ответственности: поддержание канонического игрового состояния глобального матча, выполнение tick loop с фиксированным интервалом (20 tps = 50ms), серверная валидация коллизий снарядов (снаряд × стена, снаряд × хитбокс игрока), авторитетное начисление урона и фиксация смертей, управление жизненным циклом сессий (join, respawn, leave, disconnect), уведомление auth-сервиса о результатах матча (kills, deaths, time_played) после завершения сессии игрока.

### 2. API контракты

Socket.IO события (полный контракт в INT-1):

- **ADDED:** `playerJoin` (client→server) — игрок подключается с выбором класса и имени
- **ADDED:** `playerMove` (client→server) — обновление позиции и угла поворота игрока
- **ADDED:** `playerShoot` (client→server) — выстрел: координаты и тип снаряда
- **ADDED:** `playerAbility` (client→server) — использование Q-способности
- **ADDED:** `playerRespawn` (client→server) — респаун с выбором нового класса
- **ADDED:** `gameState` (server→client, broadcast) — полный снимок состояния при подключении
- **ADDED:** `gameStateDelta` (server→client, broadcast, 20 tps) — дельта игрового состояния за тик
- **ADDED:** `playerHit` (server→client, broadcast) — подтверждение попадания: урон, новый HP
- **ADDED:** `playerDied` (server→client, broadcast) — смерть игрока
- **ADDED:** `playerSpawned` (server→client, broadcast) — появление/респаун игрока
- **ADDED:** `playerLeft` (server→client, broadcast) — игрок отключился

HTTP endpoint (для INT-3):

- **ADDED:** `POST /internal/match-result` — получение финального отчёта о матче от game-server к auth — см. [INT-3](#int-3-завершение-матча-game-server--auth)

### 3. Data Model

_Нет изменений в Data Model._ (game-server хранит игровое состояние только в оперативной памяти; персистентности нет — все данные сессии живут до отключения последнего игрока)

### 4. Потоки

- **ADDED:** Поток «Tick loop»:
  1. `setInterval` с интервалом 50ms (20 tps)
  2. Применить накопленные события движения игроков за тик — обновить позиции
  3. Переместить все активные снаряды: позиция += скорость × dt
  4. Проверить коллизии: снаряд × стена (AABB), снаряд × хитбокс игрока (circle)
  5. Применить урон при попадании → обновить HP → если HP ≤ 0: фиксировать смерть, начислить kill убийце
  6. Проверить кулдауны способностей — обновить таймеры
  7. Сформировать `gameStateDelta` — broadcast всем подключённым клиентам

- **ADDED:** Поток «Подключение игрока»:
  1. Socket.IO соединение установлено — извлечь JWT из cookie (если есть) → верифицировать
  2. Создать объект `PlayerState` (guestId или userId, имя, начальная позиция)
  3. Отправить `gameState` (полный снимок) новому игроку
  4. Broadcast `playerSpawned` всем остальным
  5. Ждать `playerJoin` с выбором класса — применить характеристики класса

- **ADDED:** Поток «Отключение / disconnect»:
  1. Socket.IO событие `disconnect` — удалить `PlayerState` из gameState
  2. Рассчитать time_played для игрока
  3. Если игрок был авторизован — отправить `POST /internal/match-result` в auth
  4. Broadcast `playerLeft({playerId})` всем остальным

- **ADDED:** Поток «Лазер Танка»:
  1. Получено `playerAbility({class: "tank"})` — начало зарядки 1 секунда
  2. Через 1с: ray-cast от позиции Танка по направлению взгляда до первой стены
  3. Все игроки на луче получают урон (hitScan модель)
  4. Broadcast `playerHit` для каждого задетого, обновить leaderboard при kills
  5. Установить кулдаун 5 секунд

### 5. Code Map

#### Tech Stack

| Технология | Версия | Назначение |
|-----------|--------|-----------|
| Node.js | 20 LTS | Server runtime (см. [Выбор технологий](#выбор-технологий)) |
| TypeScript | 5 | Типизация |
| Socket.IO server | 4 | WebSocket-сервер, управление подключениями |
| tsx / ts-node | — | Запуск TypeScript в development |

- **ADDED:** `src/game-server/package.json` — зависимости сервиса
- **ADDED:** `src/game-server/tsconfig.json` — TypeScript конфигурация
- **ADDED:** `src/game-server/index.ts` — точка входа: HTTP-сервер + Socket.IO attach
- **ADDED:** `src/game-server/game/GameState.ts` — класс GameState: коллекции игроков, снарядов, стен; методы обновления
- **ADDED:** `src/game-server/game/TickLoop.ts` — фиксированный tick loop 20 tps (setInterval)
- **ADDED:** `src/game-server/game/PhysicsEngine.ts` — AABB коллизии стен, circle-коллизии игроков, перемещение снарядов
- **ADDED:** `src/game-server/game/ClassConfig.ts` — конфигурация классов: HP, скорость, урон, кулдауны (Снайпер/Танк/Штурмовик)
- **ADDED:** `src/game-server/game/MapConfig.ts` — карта 2400×1800: координаты 10 прямоугольных стен, spawn-точки
- **ADDED:** `src/game-server/handlers/connectionHandler.ts` — join, disconnect, spawn логика
- **ADDED:** `src/game-server/handlers/inputHandler.ts` — playerMove, playerShoot, playerAbility, playerRespawn
- **ADDED:** `src/game-server/services/authService.ts` — HTTP-клиент для `POST /internal/match-result` к auth
- **ADDED:** `src/game-server/middleware/jwtVerify.ts` — верификация JWT из Socket.IO handshake cookie (без запроса к auth)
- **ADDED:** `src/game-server/types/game.ts` — shared-типы событий (симлинк или path alias на `src/game-client/types/game.ts`)

### 6. Зависимости

- **ADDED:** Предоставляет (Socket.IO): клиентам — INT-1 (тики, события, бродкасты)
- **ADDED:** Вызывает (HTTP/REST): auth → INT-3 (уведомление о завершении матча, match-result)
- **ADDED:** Shared (`src/game-client/types/game.ts` / `@shared/game`): типы событий Socket.IO переиспользуются с game-client; scope = shared

### 7. Доменная модель

- **ADDED:** Агрегат `Match` — глобальный матч: один экземпляр на сервер, содержит все `PlayerState`, снаряды, leaderboard, Map
- **ADDED:** Агрегат `PlayerState` — состояние игрока в матче: `playerId`, `userId?`, `guestId?`, `class`, `x`, `y`, `angle`, `hp`, `maxHp`, `speed`, `kills`, `deaths`, `joinedAt`, `abilityCooldowns`
- **ADDED:** Агрегат `Projectile` — снаряд: `id`, `ownerId`, `x`, `y`, `angle`, `speed`, `damage`, `type`
- **ADDED:** Агрегат `Wall` — статическое препятствие: `x`, `y`, `width`, `height`
- **ADDED:** Событие `PlayerKilled` — внутреннее: `{victimId, killerId, timestamp}` → триггер обновления leaderboard и kill/death статистики
- **ADDED:** Событие `MatchResultRecorded` — внешнее (к auth): `{userId, kills, deaths, timePlayed}` — отправляется при disconnect авторизованного игрока

### 8. Границы автономии LLM

| Область | Уровень | Примечание |
|---------|---------|------------|
| MapConfig (координаты стен, spawn-точки) | Свободно | Геймдизайн, итеративно |
| ClassConfig (HP, скорость, урон, кулдауны) | Свободно | Баланс, итеративно |
| Формат gameStateDelta (поля дельты) | Флаг | Изменение нарушает контракт с game-client (INT-1) |
| Tick rate (20 tps) | Флаг | Изменение влияет на latency и нагрузку |
| Алгоритм коллизий (PhysicsEngine) | Флаг | Расхождение с клиентом = визуальные артефакты |
| Верификация JWT без запроса к auth | Свободно | Stateless: только проверка подписи |
| Засчитывание урона без серверной валидации | CONFLICT | Нарушение REQ-8 (авторитетная модель) |
| Хранение игрового состояния в БД (не in-memory) | CONFLICT | Не предусмотрено архитектурой |
| Отправка match-result напрямую в БД auth | CONFLICT | Связь только через HTTP API (INT-3) |

### 9. Решения по реализации

- **Tick rate 20 tps (50ms), а не 30 tps или 60 tps:** Выбрано значение 20 tps. WHY: 30 tps (33ms) и выше увеличивают CPU нагрузку на сервер при 20 игроках — коллизии и физика пересчитываются чаще. 20 tps достаточно для казуального шутера (latency < 100ms), клиент компенсирует интерполяцией. REQ-28 фиксирует значение как итог Design.

- **In-memory gameState, без Redis / persistence:** Состояние матча хранится только в оперативной памяти Node.js процесса. WHY: единственный глобальный матч без persistence-требований; добавление Redis/Redis Pub-Sub избыточно для v0.1.0 с максимум 20 игроками. При падении сервера матч просто начинается заново — данные сессий (kills за матч) не критичны (накопленная статистика хранится в PostgreSQL через auth).

- **HitScan для лазера Танка, а не projectile-based:** Лазер реализован как мгновенный ray-cast (hitScan), а не медленным снарядом. WHY: лазерный луч визуально и физически должен быть мгновенным (см. REQ-5 "лазерный луч"). Projectile-based подход потребовал бы ожидания нескольких тиков, что создаёт визуальный конфликт с анимацией.

- **JWT верификация на game-server без обращения к auth:** game-server хранит JWT_SECRET как переменную окружения и верифицирует токены самостоятельно (jwtVerify.ts). WHY: при каждом Socket.IO событии (20 tps × 20 игроков = 400 событий/сек) синхронный запрос к auth невозможен. Stateless верификация JWT — стандартный паттерн для высокочастотных соединений.

- **AABB для стен, Circle для игроков:** Стены используют AABB (axis-aligned bounding box), игроки — круговой хитбокс. WHY: AABB оптимален для прямоугольных стен (O(1) проверка). Circle для игроков упрощает математику столкновений снарядов (нет угла поворота). Комбинация покрывает все нужные сценарии из REQ-3 и REQ-18.

- **Числовые значения баланса классов (REQ-19, REQ-25, REQ-26):** Зафиксированы на основе анализа референса:
  - Базовая скорость движения: 4 px/tick
  - Танк: HP 200, скорость ×0.75 (3 px/tick), лазер damage ×3
  - Штурмовик: HP 100, скорость ×1.2 (4.8 px/tick), dash 150px
  - Снайпер: HP 100, скорость ×1.0 (4 px/tick), zoom ×1.6
  - Урон обычного выстрела (ЛКМ): 10
  - Урон снайперского выстрела (Q): 20
  - Скорость обычной пули: 16 px/frame; снайперской: 56 px/frame
  WHY: значения из работающего референса обеспечивают проверенный баланс. ClassConfig хранит эти значения и допускает итеративные правки (§ 8: уровень «Свободно»).

## SVC-3: auth

**Тип:** новый — сервис аутентификации и хранения статистики. Отвечает за регистрацию пользователей (логин + bcrypt-хэш пароля), вход с выдачей JWT в httpOnly cookie, выход (очистка cookie), хранение пользователей и накопленной статистики (kills, deaths, time_played) в PostgreSQL через Prisma ORM, валидацию JWT токенов для game-server, защиту от брутфорса (rate limiting по IP на эндпоинтах аутентификации). Стек: TypeScript/Node.js, Express.js v4, Prisma ORM, PostgreSQL 16, jsonwebtoken, bcryptjs. **Решение:** добавлен (новый сервис).

### 1. Назначение

ADDED: auth — новый сервис аутентификации и хранения пользовательской статистики. Зона ответственности: управление учётными записями игроков (регистрация, вход, выход), выдача и хранение JWT в httpOnly cookie, накопление межсессионной статистики игроков (kills, deaths, time_played) в PostgreSQL, обработка внутренних запросов от game-server с результатами матча, защита от брутфорса через rate limiting.

### 2. API контракты

- **ADDED:** `POST /api/v1/auth/register`
  - Описание: регистрация нового пользователя
  - Auth: нет (публичный)
  - Request body: `{"username": "string (3–20, [a-zA-Z0-9_])", "password": "string (min 6)"}`
  - Response 201: `{"id": "uuid", "username": "string"}`
  - Errors: 409 `CONFLICT` (username занят), 422 `VALIDATION_ERROR` (невалидные данные)

- **ADDED:** `POST /api/v1/auth/login`
  - Описание: вход по логину/паролю, установка JWT в httpOnly cookie
  - Auth: нет (публичный)
  - Request body: `{"username": "string", "password": "string"}`
  - Response 200: `{"id": "uuid", "username": "string"}` + Set-Cookie: `token=<JWT>; HttpOnly; SameSite=Strict; Path=/`
  - Errors: 401 `UNAUTHORIZED` (неверные credentials), 429 `RATE_LIMITED` (превышен лимит попыток)

- **ADDED:** `POST /api/v1/auth/logout`
  - Описание: выход — очистка JWT cookie
  - Auth: опционально (очищает cookie независимо от наличия JWT)
  - Request body: нет
  - Response 200: `{"success": true}` + Set-Cookie: очистка `token`
  - Errors: нет (идемпотентный)

- **ADDED:** `GET /api/v1/auth/me`
  - Описание: получение профиля и статистики текущего пользователя
  - Auth: JWT в cookie (обязателен)
  - Response 200: `{"id": "uuid", "username": "string", "stats": {"kills": 0, "deaths": 0, "timePlayed": 0}}`
  - Errors: 401 `UNAUTHORIZED` (нет или невалидный JWT)

- **ADDED:** `POST /internal/match-result` (внутренний, только от game-server)
  - Описание: запись результатов сессии игрока — см. [INT-3](#int-3-завершение-матча-game-server--auth)
  - Auth: shared secret (`X-Internal-Secret` header)
  - Request body: `{"userId": "uuid", "kills": 0, "deaths": 0, "timePlayed": 0}`
  - Response 200: `{"success": true}`
  - Errors: 401 (неверный secret), 404 `NOT_FOUND` (userId не найден)

### 3. Data Model

- **ADDED:** Таблица `users`

  | Колонка | Тип | Constraints |
  |---------|-----|-------------|
  | `id` | `UUID` | PRIMARY KEY, default `gen_random_uuid()` |
  | `username` | `VARCHAR(20)` | NOT NULL, UNIQUE |
  | `password_hash` | `VARCHAR(60)` | NOT NULL (bcrypt, 60 chars) |
  | `created_at` | `TIMESTAMPTZ` | NOT NULL, default `NOW()` |

  Индексы: UNIQUE на `username`

- **ADDED:** Таблица `player_stats`

  | Колонка | Тип | Constraints |
  |---------|-----|-------------|
  | `user_id` | `UUID` | PRIMARY KEY, FK → `users.id` ON DELETE CASCADE |
  | `kills` | `INTEGER` | NOT NULL, default 0 |
  | `deaths` | `INTEGER` | NOT NULL, default 0 |
  | `time_played` | `INTEGER` | NOT NULL, default 0 (секунды) |
  | `updated_at` | `TIMESTAMPTZ` | NOT NULL, default `NOW()` |

### 4. Потоки

- **ADDED:** Поток «Регистрация»:
  1. `POST /api/v1/auth/register` получен
  2. Валидация входных данных (username: 3–20 символов `[a-zA-Z0-9_]`, password: min 6 символов)
  3. Проверить уникальность username в PostgreSQL — если занят: 409
  4. Хешировать пароль bcryptjs (saltRounds=10)
  5. Создать запись в `users` + запись в `player_stats` (нули) — транзакция Prisma
  6. Ответить 201 с `{id, username}`

- **ADDED:** Поток «Вход»:
  1. `POST /api/v1/auth/login` получен — проверить rate limit по IP (rate-limiter-flexible)
  2. Найти пользователя по username — если не найден: 401 (единый ответ против user enumeration)
  3. bcryptjs.compare(password, password_hash) — если не совпадает: 401
  4. jsonwebtoken.sign(`{sub: userId, username}`, JWT_SECRET, `{expiresIn: "24h"}`)
  5. Установить httpOnly cookie `token` с JWT
  6. Ответить 200 с `{id, username}`

- **ADDED:** Поток «Запись результатов матча»:
  1. `POST /internal/match-result` от game-server — проверить `X-Internal-Secret`
  2. Найти `player_stats` по userId — если не найден: 404
  3. Атомарное обновление: `kills += kills`, `deaths += deaths`, `time_played += timePlayed`
  4. Обновить `updated_at`
  5. Ответить 200

### 5. Code Map

#### Tech Stack

| Технология | Версия | Назначение |
|-----------|--------|-----------|
| Node.js | 20 LTS | Server runtime (см. [Выбор технологий](#выбор-технологий)) |
| TypeScript | 5 | Типизация |
| Express.js | 4 | HTTP-фреймворк (см. [Выбор технологий](#выбор-технологий)) |
| Prisma ORM | 5 | Database client, миграции (см. [Выбор технологий](#выбор-технологий)) |
| PostgreSQL | 16 | СУБД для users и stats (см. [Выбор технологий](#выбор-технологий)) |
| jsonwebtoken | 9 | Генерация и верификация JWT |
| bcryptjs | 2 | Хеширование паролей |
| rate-limiter-flexible | 5 | Rate limiting по IP |
| cookie-parser | 1 | Парсинг httpOnly cookie |

- **ADDED:** `src/auth/package.json` — зависимости сервиса
- **ADDED:** `src/auth/tsconfig.json` — TypeScript конфигурация
- **ADDED:** `src/auth/prisma/schema.prisma` — Prisma schema: модели User, PlayerStats
- **ADDED:** `src/auth/prisma/migrations/` — директория миграций
- **ADDED:** `src/auth/index.ts` — точка входа: Express app, middleware, routes
- **ADDED:** `src/auth/routes/authRoutes.ts` — маршруты `/api/v1/auth/*`
- **ADDED:** `src/auth/routes/internalRoutes.ts` — маршрут `/internal/match-result`
- **ADDED:** `src/auth/controllers/authController.ts` — обработчики register, login, logout, me
- **ADDED:** `src/auth/controllers/internalController.ts` — обработчик match-result
- **ADDED:** `src/auth/services/authService.ts` — бизнес-логика: bcrypt, JWT, валидация
- **ADDED:** `src/auth/services/statsService.ts` — накопление статистики (атомарное обновление)
- **ADDED:** `src/auth/middleware/jwtAuth.ts` — Express middleware: извлечение и верификация JWT из cookie
- **ADDED:** `src/auth/middleware/rateLimiter.ts` — rate-limiter-flexible по IP для /login, /register
- **ADDED:** `src/auth/middleware/internalAuth.ts` — проверка X-Internal-Secret для /internal/*

### 6. Зависимости

- **ADDED:** Предоставляет (REST): game-client → INT-2 (register, login, logout, me)
- **ADDED:** Принимает (HTTP/REST): game-server → INT-3 (match-result)
- **ADDED:** Хранилище: PostgreSQL 16 (локальная зависимость сервиса, нет shared-хранилища)

### 7. Доменная модель

- **ADDED:** Агрегат `User` — учётная запись игрока: `id`, `username`, `passwordHash`, `createdAt`. Инвариант: username уникален, password хранится только в хешированном виде.
- **ADDED:** Агрегат `PlayerStats` — накопленная статистика: `userId` (1:1 с User), `kills`, `deaths`, `timePlayed`. Обновляется атомарно при каждом завершении матча.
- **ADDED:** Событие `UserRegistered` — внутреннее: `{userId, username}` — триггер создания PlayerStats с нулями в той же транзакции
- **ADDED:** Событие `MatchResultReceived` — внешнее входящее от game-server: `{userId, kills, deaths, timePlayed}` — триггер накопления статистики

### 8. Границы автономии LLM

| Область | Уровень | Примечание |
|---------|---------|------------|
| Prisma schema (поля, типы) | Свободно | В рамках определённой Data Model |
| Express middleware порядок | Свободно | Порядок: helmet → cors → cookie-parser → rateLimiter → routes |
| bcrypt saltRounds | Флаг | saltRounds < 10 — снижение безопасности (REQ-24) |
| Валидация username (символы, длина) | Флаг | Изменение меняет контракт REQ-29 |
| Лимиты rate limiter (попытки/окно) | Флаг | Влияет на REQ-31 |
| Хранение пароля в открытом виде | CONFLICT | Прямое нарушение REQ-24 |
| JWT в localStorage (не httpOnly cookie) | CONFLICT | Нарушение требования безопасности |
| Прямой запрос к БД auth из game-server | CONFLICT | Связь только через HTTP API (INT-3) |
| Изменение формата JWT claims | CONFLICT | Нарушает верификацию на game-server (jwtVerify.ts) |

### 9. Решения по реализации

- **bcryptjs вместо bcrypt (нативный):** Выбрана чистая JS-реализация bcryptjs. WHY: bcrypt (нативный) требует компиляции C++ binding, что усложняет Docker-сборку. bcryptjs — drop-in замена без нативных зависимостей. Производительность хеширования некритична для auth-сервиса с малым числом операций в секунду.

- **httpOnly cookie вместо Bearer header для JWT:** JWT передаётся через Set-Cookie с флагами HttpOnly, SameSite=Strict. WHY: httpOnly cookie недоступна через JavaScript — защита от XSS-атак. SameSite=Strict защищает от CSRF. Альтернатива (Bearer в Authorization header) требует хранения токена в localStorage/sessionStorage, что уязвимо для XSS. Game-server автоматически получает cookie в Socket.IO handshake — дополнительной передачи не требуется.

- **Единый ответ 401 для "пользователь не найден" и "неверный пароль":** Оба случая при входе возвращают одинаковый 401. WHY: разные ответы позволяют перебирать существующие логины (user enumeration attack). Единый ответ предотвращает это.

- **Shared secret X-Internal-Secret для /internal/* вместо отдельного JWT:** Внутренний эндпоинт game-server → auth защищён статическим секретом из переменной окружения. WHY: JWT для внутренних сервисов избыточен — требует управления сроком жизни и обновлением. Shared secret достаточен при условии изоляции сети (Docker internal network). Эндпоинт не доступен извне через API Gateway.

- **Атомарное накопление статистики через Prisma `update` с increment:** `stats.kills += kills` реализуется через Prisma `update: { kills: { increment: kills } }`. WHY: исключает race condition при параллельных запросах (несколько матчей завершились одновременно). Альтернатива (read-modify-write) создаёт dirty read без транзакции.

- **PostgreSQL с Prisma ORM:** Структурированные данные (users ↔ player_stats, FK relationship). WHY: реляционная структура (1:1 User↔PlayerStats), ACID-транзакции при создании аккаунта (users + player_stats в одной транзакции), Prisma обеспечивает type-safe клиент и управление миграциями через schema.prisma.

## INT-1: Игровой реалтайм (game-client ↔ game-server)

**Участники:** game-server (provider) ↔ game-client (consumer)
**Паттерн:** async (Socket.IO / WebSocket)

### Контракт

**Подключение:** game-client устанавливает Socket.IO соединение с game-server. JWT из httpOnly cookie передаётся автоматически при handshake (cookie-based transport). Если JWT отсутствует — соединение устанавливается с гостевым режимом.

**Клиент → Сервер:**

| Событие | Payload | Описание |
|---------|---------|----------|
| `playerJoin` | `{class: "sniper"\|"tank"\|"assault", name: string}` | Выбор класса при входе в матч |
| `playerMove` | `{x: number, y: number, angle: number}` | Обновление позиции (отправляется с throttle ~20/сек) |
| `playerShoot` | `{x: number, y: number, angle: number, type: "normal"\|"sniper"}` | Выстрел |
| `playerAbility` | `{class: "sniper"\|"tank"\|"assault"}` | Использование Q-способности |
| `playerRespawn` | `{class: "sniper"\|"tank"\|"assault"}` | Выбор класса при респауне |

**Сервер → Клиент:**

| Событие | Payload | Описание |
|---------|---------|----------|
| `gameState` | `{players: Player[], walls: Wall[]}` | Полный снимок при подключении |
| `gameStateDelta` | `{players: PlayerDelta[], projectiles: Projectile[], leaderboard: LeaderboardEntry[]}` | Дельта каждые 50ms (20 tps), broadcast всем |
| `playerHit` | `{victimId: string, damage: number, newHp: number, attackerId: string}` | Подтверждение попадания, broadcast |
| `playerDied` | `{victimId: string, killerId: string}` | Смерть игрока, broadcast |
| `playerSpawned` | `{playerId: string, class: string, x: number, y: number, hp: number}` | Появление/респаун, broadcast |
| `playerLeft` | `{playerId: string}` | Отключение игрока, broadcast |

**Типы:**
```typescript
interface Player { id: string; name: string; class: string; x: number; y: number; angle: number; hp: number; maxHp: number; }
interface PlayerDelta { id: string; x?: number; y?: number; angle?: number; hp?: number; }
interface Projectile { id: string; ownerId: string; x: number; y: number; angle: number; type: string; }
interface LeaderboardEntry { id: string; name: string; kills: number; }
interface Wall { x: number; y: number; width: number; height: number; }
```

### Sequence

```mermaid
sequenceDiagram
    participant C as game-client
    participant S as game-server

    C->>S: connect (cookie: token=JWT или гость)
    S-->>C: gameState {players, walls}
    C->>S: playerJoin {class, name}
    S-->>C: playerSpawned {playerId, class, x, y, hp} [broadcast]

    loop Tick loop 20 tps
        S-->>C: gameStateDelta {players, projectiles, leaderboard} [broadcast]
    end

    C->>S: playerMove {x, y, angle}
    C->>S: playerShoot {x, y, angle, type}
    S-->>C: playerHit {victimId, damage, newHp, attackerId} [broadcast]

    alt HP <= 0
        S-->>C: playerDied {victimId, killerId} [broadcast]
        Note over C: Overlay 30s таймер
        C->>S: playerRespawn {class}
        S-->>C: playerSpawned {playerId, class, x, y, hp} [broadcast]
    end

    C->>S: disconnect
    S-->>C: playerLeft {playerId} [broadcast другим]
```

## INT-2: Аутентификация (game-client ↔ auth)

**Участники:** auth (provider) ↔ game-client (consumer)
**Паттерн:** sync (REST)

### Контракт

**POST /api/v1/auth/register**

Request:
```json
{ "username": "player1", "password": "secret123" }
```
Response 201:
```json
{ "id": "550e8400-e29b-41d4-a716-446655440000", "username": "player1" }
```
Errors:
- 409 `{"error": {"code": "CONFLICT", "message": "Username already taken"}}`
- 422 `{"error": {"code": "VALIDATION_ERROR", "message": "Username must be 3-20 chars, [a-zA-Z0-9_]"}}`

---

**POST /api/v1/auth/login**

Request:
```json
{ "username": "player1", "password": "secret123" }
```
Response 200:
```json
{ "id": "550e8400-e29b-41d4-a716-446655440000", "username": "player1" }
```
Set-Cookie: `token=<JWT>; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`

Errors:
- 401 `{"error": {"code": "UNAUTHORIZED", "message": "Invalid credentials"}}`
- 429 `{"error": {"code": "RATE_LIMITED", "message": "Too many login attempts, try again in 60s"}}`

---

**POST /api/v1/auth/logout**

Response 200:
```json
{ "success": true }
```
Set-Cookie: `token=; HttpOnly; Max-Age=0` (очистка)

---

**GET /api/v1/auth/me**

Auth: JWT в cookie (обязателен)

Response 200:
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "username": "player1",
  "stats": { "kills": 42, "deaths": 15, "timePlayed": 7200 }
}
```
Errors:
- 401 `{"error": {"code": "UNAUTHORIZED", "message": "Authentication required"}}`

### Sequence

```mermaid
sequenceDiagram
    participant C as game-client
    participant A as auth

    alt Регистрация
        C->>A: POST /api/v1/auth/register {username, password}
        A-->>C: 201 {id, username}
    end

    alt Вход
        C->>A: POST /api/v1/auth/login {username, password}
        A-->>C: 200 {id, username} + Set-Cookie: token=JWT
    end

    C->>A: GET /api/v1/auth/me (cookie: token)
    A-->>C: 200 {id, username, stats}

    Note over C: Подключение к game-server<br/>cookie передаётся автоматически

    alt Выход
        C->>A: POST /api/v1/auth/logout
        A-->>C: 200 {success: true} + Clear-Cookie
    end
```

## INT-3: Завершение матча (game-server → auth)

**Участники:** auth (provider) ↔ game-server (consumer)
**Паттерн:** sync (REST, внутренний)

### Контракт

**POST /internal/match-result**

Auth: `X-Internal-Secret: <INTERNAL_SECRET>` (shared secret из переменной окружения)

Request:
```json
{
  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "kills": 5,
  "deaths": 2,
  "timePlayed": 300
}
```
Response 200:
```json
{ "success": true }
```
Errors:
- 401 `{"error": {"code": "UNAUTHORIZED", "message": "Invalid internal secret"}}`
- 404 `{"error": {"code": "NOT_FOUND", "message": "User not found"}}`

Endpoint вызывается game-server при отключении авторизованного игрока. Для гостей (userId отсутствует) запрос не отправляется.

### Sequence

```mermaid
sequenceDiagram
    participant S as game-server
    participant A as auth

    Note over S: Игрок (авторизованный) отключился
    S->>S: Рассчитать kills, deaths, timePlayed за сессию
    S->>A: POST /internal/match-result {userId, kills, deaths, timePlayed}
    Note over A: Атомарное обновление player_stats<br/>kills += kills, deaths += deaths, time_played += timePlayed
    A-->>S: 200 {success: true}

    alt userId не найден
        A-->>S: 404 NOT_FOUND
        Note over S: Логировать ошибку, не блокировать
    end

    alt auth недоступен (network error / timeout)
        S->>S: Retry до 3 раз с exponential backoff (1s, 2s, 4s)
        alt Все retry исчерпаны
            Note over S: Логировать ошибку, продолжить (игра не блокируется)
        end
    end
```

## Системные тест-сценарии

| ID | Сценарий | Участники | Тип | Источник |
|----|----------|-----------|-----|----------|
| STS-1 | Гостевой вход: игрок открывает страницу, нажимает «Играть как гость», выбирает класс — появляется на карте, получает gameState | game-client, game-server | e2e | INT-1 |
| STS-2 | Регистрация → вход → статистика: игрок регистрируется, входит, статистика доступна через GET /api/v1/auth/me | game-client, auth | e2e | INT-2 |
| STS-3 | Дублирующийся логин: попытка зарегистрироваться с уже занятым username — ответ 409 | game-client, auth | e2e | INT-2 |
| STS-4 | Rate limiting: 6 неудачных попыток входа с одного IP за окно — 7-я возвращает 429 | game-client, auth | integration | INT-2 |
| STS-5 | Мультиплеер 2 игрока: два клиента подключаются, один стреляет — второй получает gameStateDelta с обновлённым HP | game-client × 2, game-server | e2e | INT-1 |
| STS-6 | Смерть и респаун: HP игрока достигает 0 — сервер отправляет playerDied, клиент показывает таймер, после playerRespawn оба клиента получают playerSpawned | game-client × 2, game-server | e2e | INT-1 |
| STS-7 | Disconnect: игрок закрывает вкладку — остальные клиенты получают playerLeft | game-client × 2, game-server | e2e | INT-1 |
| STS-8 | Запись статистики: авторизованный игрок отключается — game-server вызывает POST /internal/match-result, статистика обновляется в PostgreSQL | game-server, auth | integration | INT-3 |
| STS-9 | Full flow: игрок регистрируется, входит, подключается к game-server, убивает противника, отключается — статистика (kills+1) доступна в GET /api/v1/auth/me | game-client, game-server, auth | e2e | INT-1, INT-2, INT-3 |
| STS-10 | Нагрузочный тест: 10 одновременных игроков, 60 секунд игры — latency gameStateDelta < 100ms, FPS клиента ≥ 30 | game-client × 10, game-server | load | INT-1 |
| STS-11 | Q-способности: Снайпер нажимает Q — снайперский снаряд наносит 20 урона; Танк заряжает Q 1с — лазер наносит урон по линии; Штурмовик нажимает Q — dash на 150px. Сервер корректно валидирует и broadcast'ит результат | game-client × 2, game-server | e2e | INT-1 |
| STS-12 | Fog of war: игрок за стеной не виден клиенту (ray-casting polygon корректно скрывает область); при выходе из-за стены — игрок появляется. Визуальный тест клиентской фильтрации | game-client, game-server | e2e | INT-1 |

## Предложения

_Все предложения обработаны._
