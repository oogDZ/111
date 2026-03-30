---
description: auth — сервис аутентификации и хранения статистики игроков для мультиплеерного шутера.
standard: specs/.instructions/docs/service/standard-service.md
criticality: critical-high
---

# auth

## Назначение

auth — сервис аутентификации и хранения пользовательской статистики. Зона ответственности: управление учётными записями игроков (регистрация, вход, выход), выдача и хранение JWT в httpOnly cookie, накопление межсессионной статистики игроков (kills, deaths, time_played) в PostgreSQL, обработка внутренних запросов от game-server с результатами матча, защита от брутфорса через rate limiting. Основные потребители: game-client (REST API для регистрации, входа, профиля) и game-server (внутренний HTTP-эндпоинт для записи результатов матча).

**Обоснование критичности:** Уровень `critical-high` — при недоступности auth зарегистрированные игроки не могут войти в аккаунт и их статистика не сохраняется. Гостевой режим продолжает работать (game-server не зависит от auth при работе гостей), однако полная недоступность сервиса блокирует регистрацию и авторизацию — ключевые точки входа для постоянных игроков.

## API контракты

auth предоставляет 5 эндпоинтов: 4 публичных REST-эндпоинта (`/api/v1/auth/*`) для game-client и 1 внутренний эндпоинт (`/internal/match-result`) для game-server. Все публичные эндпоинты следуют конвенциям из [conventions.md](../.system/conventions.md).

### POST /api/v1/auth/register

Регистрация нового пользователя по логину и паролю.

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

**Errors:** 409 `{"error": {"code": "CONFLICT", "message": "Username already taken"}}`, 422 `{"error": {"code": "VALIDATION_ERROR", "message": "Username must be 3-20 chars, [a-zA-Z0-9_]"}}`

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

Set-Cookie: `token=<JWT>; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`

**Errors:** 401 `{"error": {"code": "UNAUTHORIZED", "message": "Invalid credentials"}}`, 429 `{"error": {"code": "RATE_LIMITED", "message": "Too many login attempts, try again in 60s"}}`

---

### POST /api/v1/auth/logout

Выход — очистка JWT cookie. Идемпотентный.

- **Auth:** опционально (очищает cookie независимо от наличия JWT)
- **Паттерн:** sync | **Протокол:** REST/JSON

**Response 200:**
```json
{ "success": true }
```

Set-Cookie: `token=; HttpOnly; Max-Age=0`

**Errors:** нет (идемпотентный)

---

### GET /api/v1/auth/me

Получение профиля и статистики текущего авторизованного пользователя.

- **Auth:** JWT в cookie (обязателен)
- **Паттерн:** sync | **Протокол:** REST/JSON

**Response 200:**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "username": "player1",
  "stats": { "kills": 42, "deaths": 15, "timePlayed": 7200 }
}
```

**Errors:** 401 `{"error": {"code": "UNAUTHORIZED", "message": "Authentication required"}}`

---

### POST /internal/match-result

Запись результатов сессии игрока — внутренний эндпоинт, вызывается только game-server. Недоступен извне через API Gateway.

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

**Errors:** 401 `{"error": {"code": "UNAUTHORIZED", "message": "Invalid internal secret"}}`, 404 `{"error": {"code": "NOT_FOUND", "message": "User not found"}}`

## Data Model

auth использует PostgreSQL 16 как единственное хранилище. Хранит учётные записи игроков и накопленную межсессионную статистику. Две таблицы связаны отношением 1:1 (users ↔ player_stats), создаются в одной транзакции при регистрации.

### users (PostgreSQL)

| Колонка | Тип | Constraints | Описание |
|---------|-----|------------|----------|
| `id` | `UUID` | PK, DEFAULT `gen_random_uuid()` | Идентификатор пользователя |
| `username` | `VARCHAR(20)` | NOT NULL, UNIQUE | Логин (3–20 символов, `[a-zA-Z0-9_]`) |
| `password_hash` | `VARCHAR(60)` | NOT NULL | bcrypt-хэш пароля (60 символов) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | Дата регистрации |

**Индексы:**
- `users_username_key` — UNIQUE по `username` (проверка уникальности при регистрации)

### player_stats (PostgreSQL)

| Колонка | Тип | Constraints | Описание |
|---------|-----|------------|----------|
| `user_id` | `UUID` | PK, FK → `users.id` ON DELETE CASCADE | Идентификатор пользователя (1:1) |
| `kills` | `INTEGER` | NOT NULL, DEFAULT 0 | Суммарные убийства за все сессии |
| `deaths` | `INTEGER` | NOT NULL, DEFAULT 0 | Суммарные смерти за все сессии |
| `time_played` | `INTEGER` | NOT NULL, DEFAULT 0 | Суммарное время в игре (секунды) |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | Дата последнего обновления статистики |

## Потоки

Запросы принимаются Express.js в `routes/`, передаются в `controllers/`, бизнес-логика выполняется в `services/`, данные сохраняются в PostgreSQL через Prisma ORM. Для нового эндпоинта — добавить route в `routes/`, handler в `controllers/`, логику в `services/`. Middleware `jwtAuth.ts` применяется к защищённым маршрутам.

### Регистрация

```
1. game-client → routes/authRoutes.ts: POST /api/v1/auth/register {username, password}
2. controllers/authController.ts: вызвать authService.register(username, password)
3. services/authService.ts: валидировать username (3–20, [a-zA-Z0-9_]), password (min 6)
5. services/authService.ts → Prisma: SELECT users WHERE username = ? (проверка уникальности)
6. services/authService.ts: bcryptjs.hash(password, saltRounds=10)
7. services/authService.ts → Prisma: транзакция — INSERT users + INSERT player_stats (нули)
8. controllers/authController.ts → game-client: 201 {id, username}
```

### Вход

```
1. game-client → routes/authRoutes.ts: POST /api/v1/auth/login {username, password}
2. middleware/rateLimiter.ts: проверить rate limit по IP — если превышен: 429
3. controllers/authController.ts: вызвать authService.login(username, password)
4. services/authService.ts → Prisma: SELECT users WHERE username = ? — если не найден: 401
5. services/authService.ts: bcryptjs.compare(password, password_hash) — если не совпадает: 401
6. services/authService.ts: jsonwebtoken.sign({sub: userId, username}, JWT_SECRET, {expiresIn: "24h"})
7. controllers/authController.ts → game-client: 200 {id, username} + Set-Cookie: token=JWT
```

### Запись результатов матча

```
1. game-server → routes/internalRoutes.ts: POST /internal/match-result {userId, kills, deaths, timePlayed}
2. middleware/internalAuth.ts: проверить X-Internal-Secret — если неверный: 401
3. controllers/internalController.ts: вызвать statsService.recordMatchResult(userId, kills, deaths, timePlayed)
4. services/statsService.ts → Prisma: SELECT player_stats WHERE user_id = ? — если не найден: 404
5. services/statsService.ts → Prisma: UPDATE player_stats SET kills += kills, deaths += deaths, time_played += timePlayed, updated_at = NOW()
6. controllers/internalController.ts → game-server: 200 {success: true}
```

## Code Map

### Tech Stack

| Технология | Версия | Назначение | Стандарт |
|-----------|--------|-----------|---------|
| Node.js | 20 LTS | Server runtime | — |
| TypeScript | 5 | Типизация | — |
| Express.js | 4 | HTTP-фреймворк | — |
| Prisma ORM | 5 | Database client, миграции | — |
| PostgreSQL | 16 | СУБД для users и stats | [standard-postgresql.md](../.technologies/standard-postgresql.md) |
| jsonwebtoken | 9 | Генерация и верификация JWT | — |
| bcryptjs | 2 | Хеширование паролей | — |
| rate-limiter-flexible | 5 | Rate limiting по IP | — |
| cookie-parser | 1 | Парсинг httpOnly cookie | — |

### Пакеты

Код организован по слоям: `routes/` → `controllers/` → `services/` → Prisma (хранилище). Middleware применяется на уровне Express app и на уровне отдельных роутеров.

| Пакет | Назначение | Ключевые модули |
|-------|-----------|----------------|
| `src/auth/` | Корень сервиса | `index.ts`, `package.json`, `tsconfig.json` |
| `src/auth/prisma/` | Prisma schema и миграции | `schema.prisma`, `migrations/` |
| `src/auth/routes/` | Express-маршруты | `authRoutes.ts`, `internalRoutes.ts` |
| `src/auth/controllers/` | Обработчики запросов | `authController.ts`, `internalController.ts` |
| `src/auth/services/` | Бизнес-логика | `authService.ts`, `statsService.ts` |
| `src/auth/middleware/` | Express middleware | `jwtAuth.ts`, `rateLimiter.ts`, `internalAuth.ts` |

### Точки входа

- HTTP сервер: `src/auth/index.ts` — Express app, подключение middleware, маршруты

### Внутренние зависимости

```
routes/authRoutes.ts → controllers/authController.ts → services/authService.ts → Prisma
routes/authRoutes.ts → middleware/rateLimiter.ts
routes/authRoutes.ts → middleware/jwtAuth.ts (для /me)
routes/internalRoutes.ts → controllers/internalController.ts → services/statsService.ts → Prisma
routes/internalRoutes.ts → middleware/internalAuth.ts
```

**Как добавить новый функционал:**
- Новый публичный endpoint → добавить route в `routes/authRoutes.ts`, handler в `controllers/authController.ts`, логику в `services/authService.ts`
- Новый внутренний endpoint → добавить route в `routes/internalRoutes.ts`, handler в `controllers/internalController.ts`, применить `middleware/internalAuth.ts`

### Makefile таргеты

| Таргет | Команда | Описание |
|--------|---------|----------|
| test | `make test-auth` | Unit + integration тесты сервиса |
| lint | `make lint-auth` | Линтинг кода сервиса |
| build | `make build-auth` | Сборка Docker-образа |

## Зависимости

auth зависит только от PostgreSQL как внешнего хранилища. Другие сервисы (game-client, game-server) являются потребителями auth, а не его зависимостями.

### PostgreSQL — хранение аккаунтов и статистики

auth использует PostgreSQL 16 как единственное хранилище. Подключается через Prisma ORM (connection string из переменной окружения `DATABASE_URL`). При недоступности PostgreSQL сервис полностью неработоспособен — все эндпоинты возвращают 500. Нет shared-хранилища с другими сервисами.
Паттерн: **Conformist** (Prisma schema полностью определяет структуру данных, зависимость от PostgreSQL-специфичных типов — UUID, TIMESTAMPTZ).

## Доменная модель

auth реализует домен аутентификации и накопления игровой статистики. Основные сущности: учётная запись игрока (`User`) и её статистика (`PlayerStats`). Жизненный цикл: регистрация → активный аккаунт → накопление статистики при каждом завершении матча.

### Агрегаты

| Агрегат | Описание |
|---------|----------|
| `User` | Учётная запись игрока: `id`, `username`, `passwordHash`, `createdAt`. Жизненный цикл: created → active. Инвариант: username уникален, password хранится только в хешированном виде |
| `PlayerStats` | Накопленная статистика: `userId` (1:1 с User), `kills`, `deaths`, `timePlayed`. Обновляется атомарно при каждом завершении матча |

### Инварианты

- username уникален в системе
- password хранится только в виде bcrypt-хэша (saltRounds ≥ 10)
- `player_stats` создаётся одновременно с `users` в одной транзакции (нулевые значения)
- `player_stats.kills`, `deaths`, `time_played` — неотрицательные значения, обновляются только атомарным increment

### Доменные события

| Событие | Описание |
|---------|----------|
| `UserRegistered` | Возникает при регистрации → триггер создания `PlayerStats` с нулями в той же транзакции |
| `MatchResultReceived` | Входящее от game-server: `{userId, kills, deaths, timePlayed}` → триггер накопления статистики через атомарный increment |

## Границы автономии LLM

- **Свободно:** Prisma schema (поля, типы) в рамках определённой Data Model; порядок Express middleware (helmet → cors → cookie-parser → rateLimiter → routes); внутренняя структура controllers/services; формат логирования ошибок
- **Флаг:** bcrypt saltRounds (saltRounds < 10 снижает безопасность, REQ-24); валидация username (символы, длина) — изменение меняет контракт REQ-29; лимиты rate limiter (попытки/окно) — влияет на REQ-31; формат httpOnly cookie (флаги SameSite, Secure, Path)
- **CONFLICT:** хранение пароля в открытом виде (прямое нарушение REQ-24); JWT в localStorage вместо httpOnly cookie (нарушение требования безопасности); прямой запрос к БД auth из game-server минуя HTTP API (нарушение INT-3); изменение формата JWT claims `{sub, username}` (нарушает верификацию на game-server в `jwtVerify.ts`); изменение схемы таблиц `users` или `player_stats` без миграции Prisma

## Planned Changes

<!-- chain: 0002-multiplayer-2d-shooter -->
Из Design 0002: сервис создан. ADDED: § 1 Назначение (управление аккаунтами, JWT, статистика, rate limiting); § 2 API контракты (POST /register, POST /login, POST /logout, GET /me, POST /internal/match-result); § 3 Data Model (таблицы users, player_stats в PostgreSQL); § 4 Потоки (Регистрация, Вход, Запись результатов матча); § 5 Code Map (TypeScript/Node.js, Express.js, Prisma ORM, PostgreSQL 16, JWT, bcryptjs, rate-limiter-flexible); § 6 Зависимости (PostgreSQL); § 7 Доменная модель (агрегаты User, PlayerStats; события UserRegistered, MatchResultReceived); § 8 Границы автономии LLM.
<!-- /chain: 0002-multiplayer-2d-shooter -->

## Changelog

- **Создание сервиса** | DONE 2026-03-30 — первоначальная документация.
