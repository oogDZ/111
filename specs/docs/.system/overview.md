---
description: Архитектура системы — карта сервисов, связи, потоки, домены
standard: specs/.instructions/docs/overview/standard-overview.md
standard-version: v1.1
---

# Архитектура системы

## Назначение системы

Многопользовательский 2D top-down шутер — браузерная аркада с тремя классами персонажей (Снайпер, Танк, Штурмовик). Игроки подключаются к единому глобальному матчу в реальном времени через Socket.IO, управляют персонажем (WASD + мышь), стреляют и используют Q-способности. Система поддерживает гостевой режим без регистрации (анонимный session ID) и аккаунты с накоплением межсессионной статистики (kills, deaths, time_played) в PostgreSQL. Fog of war вычисляется на клиенте через ray-casting; серверная авторитетная модель валидирует коллизии и урон.

## Карта сервисов

Система разделена на 3 сервиса. game-server — авторитетный сервер реалтайм-игры, центральный узел для всех игровых событий. game-client — браузерный клиент, рендерит состояние и отправляет действия игрока. auth — вспомогательный сервис для аккаунтов и статистики, не участвует в игровом цикле напрямую.

| Сервис | Зона ответственности | Критичность | Владеет данными | Ключевые API |
|--------|---------------------|-------------|----------------|-------------|
| auth | Аутентификация, JWT, хранение статистики игроков | critical-high | users, player_stats | POST /api/v1/auth/register, POST /api/v1/auth/login, GET /api/v1/auth/me, POST /internal/match-result |
| game-client | Браузерный клиент: рендеринг, ввод, fog of war | critical-high | — | Socket.IO events |
| game-server | Авторитетный сервер игры: tick loop, коллизии, leaderboard | critical-high | gameState (in-memory) | Socket.IO events, POST /internal/match-result |

```mermaid
graph TD
    subgraph "Core"
        GS["game-server"]
        AUTH["auth"]
    end
    subgraph "Client"
        GC["game-client"]
    end

    GC -->|"WS/Socket.IO: игровые события"| GS
    GC -->|"REST: login, register, me"| AUTH
    GS -->|"REST: match-result (internal)"| AUTH
```

## Связи между сервисами

В системе два паттерна коммуникации. **Асинхронный Socket.IO (WebSocket)** используется для игрового реалтайма: game-client и game-server обмениваются событиями (20 tps тики, действия игрока). **Синхронный REST** используется для аутентификации и записи статистики: game-client обращается к auth за профилем и JWT, game-server уведомляет auth о завершении матча. game-server является центральным узлом игрового процесса — он верифицирует JWT самостоятельно (stateless, без обращения к auth при каждом событии). Прямых связей между game-client и game-server через REST нет — только Socket.IO.

| Источник | Приёмник | Протокол | Назначение | Паттерн |
|----------|---------|----------|-----------|---------|
| game-client | auth | REST | Регистрация, вход, профиль, выход | sync, request-reply |
| game-client | game-server | WS (Socket.IO) | Игровые события: движение, стрельба, способности | async, event-driven |
| game-server | auth | REST | Запись результатов матча при отключении игрока | sync, request-reply |

При добавлении нового сервиса: если сервис работает с аутентификацией — верифицировать JWT локально через JWT_SECRET (stateless, как в game-server) или обращаться к auth через REST. Если сервис генерирует игровые события — интегрироваться через Socket.IO контракт (INT-1). Внутренние сервисы используют X-Internal-Secret для обращения к /internal/* эндпоинтам auth.

## Сквозные потоки

Ниже описаны ключевые сценарии, покрывающие оба паттерна коммуникации (Socket.IO и REST) и затрагивающие 2–3 сервиса. Отобраны happy-path для основных функций: гостевой вход, авторизованный вход с игрой и записью статистики, death/respawn цикл.

### Гостевой вход и начало игры

**Участники:** game-client, game-server

```
1. Игрок -> game-client: открывает страницу (браузер)
   Vue-приложение генерирует guestId (crypto.randomUUID), сохраняет в sessionStorage
2. Игрок -> game-client: нажимает «Играть как гость»
3. game-client -> game-server: Socket.IO connect (без cookie)
4. game-server -> game-client: gameState {players, walls} (Socket.IO)
5. Игрок -> game-client: выбирает класс (Снайпер/Танк/Штурмовик)
6. game-client -> game-server: playerJoin {class, name} (Socket.IO)
7. game-server -> game-client: playerSpawned {playerId, class, x, y, hp} [broadcast] (Socket.IO)
```

**Ключевые контракты:**
- Шаг 3–7: см. [game-server.md#int-1-socket-io-события](../game-server.md#int-1-socket-io-события)

### Авторизация, игра и запись статистики

**Участники:** game-client, auth, game-server

```
1. Игрок -> game-client: заполняет форму входа
2. game-client -> auth: POST /api/v1/auth/login {username, password} (REST)
3. auth -> game-client: 200 {id, username} + Set-Cookie: token=JWT; HttpOnly (REST)
4. game-client -> auth: GET /api/v1/auth/me (REST, cookie)
5. auth -> game-client: 200 {id, username, stats} (REST)
6. game-client -> game-server: Socket.IO connect (cookie с JWT передаётся автоматически)
7. game-server: верифицирует JWT из cookie (stateless, без запроса к auth)
8. game-server -> game-client: gameState {players, walls} (Socket.IO)
9. game-client -> game-server: playerJoin {class, name} (Socket.IO)
   ... (игровой процесс) ...
10. Игрок закрывает вкладку — Socket.IO disconnect
11. game-server: рассчитывает kills, deaths, timePlayed
12. game-server -> auth: POST /internal/match-result {userId, kills, deaths, timePlayed} (REST)
13. auth -> game-server: 200 {success: true} (REST)
```

**Ключевые контракты:**
- Шаг 2: см. [auth.md#post-apiv1authlogin](../auth.md#post-apiv1authlogin)
- Шаг 4: см. [auth.md#get-apiv1authme](../auth.md#get-apiv1authme)
- Шаг 12: см. [auth.md#post-internalmatch-result](../auth.md#post-internalmatch-result)

### Смерть и респаун

**Участники:** game-client, game-server

```
1. game-server: HP игрока достигает 0 — фиксирует смерть, начисляет kill убийце
2. game-server -> game-client: playerDied {victimId, killerId} [broadcast] (Socket.IO)
3. game-client: отображает death overlay с таймером 30 секунд
4. По истечении таймера игрок -> game-client: нажимает «Возродиться», выбирает класс
5. game-client -> game-server: playerRespawn {class} (Socket.IO)
6. game-server -> game-client: playerSpawned {playerId, class, x, y, hp} [broadcast] (Socket.IO)
```

**Ключевые контракты:**
- Шаг 2–6: см. [game-server.md#int-1-socket-io-события](../game-server.md#int-1-socket-io-события)

## Контекстная карта доменов

Каждый домен реализуется ровно одним сервисом (1:1). Game — корневой домен игрового процесса, работает независимо от Identity. Identity — поддерживающий домен, не участвует в игровом цикле напрямую. Паттерн связи выбирается так: если сервис принимает JWT и верифицирует его самостоятельно — Conformist. Если сервис обращается к auth для операций с аккаунтом — Conformist к Identity API.

| Домен | Реализует сервис | Агрегаты | Связь с другими доменами |
|-------|-----------------|----------|------------------------|
| Game | game-server | Match, PlayerState, Projectile, Wall | Conformist: принимает userId из JWT без адаптации. Published Language: публикует gameStateDelta, playerDied, playerSpawned всем клиентам |
| Identity | auth | User, PlayerStats | Published Language: предоставляет JWT для верификации; принимает MatchResultReceived от game-server |
| Rendering | game-client | GameSession, LocalPlayer, FogPolygon | Conformist: конформен к Game (принимает события Socket.IO без адаптации). Conformist: конформен к Identity (REST API без адаптации) |

**DDD-паттерны связей:**
- **Conformist:** game-server принимает userId из JWT без адаптации; game-client конформен к обоим серверным сервисам
- **Published Language:** game-server публикует стандартные Socket.IO события (gameStateDelta, playerDied и др.); auth предоставляет стандартный JWT для верификации
- **Shared Kernel:** shared типы игровых событий (`@shared/game`) — используются game-client и game-server (владелец: game-client/types/game.ts)

Если game-server начнёт использовать новое поле из JWT (например, `role`) — это Conformist, сервер просто читает поле без адаптации. Если понадобится адаптация формата событий между game-client и game-server — это изменение Shared Kernel (game.ts), требует синхронного обновления в обоих сервисах.

## Shared-код

В shared/ выносится код, который используется 2+ сервисами и имеет одного владельца. В данном проекте shared-типы игровых событий Socket.IO переиспользуются между game-client и game-server через TypeScript path alias `@shared/game`. Владелец отвечает за API пакета и обратную совместимость. Полные интерфейсы (сигнатуры, параметры) — в [conventions.md](conventions.md#shared-пакеты).

| Пакет | Назначение | Владелец | Потребители |
|-------|-----------|---------|-------------|
| shared/game (src/game-client/types/game.ts) | TypeScript-типы игровых событий Socket.IO: Player, PlayerDelta, Projectile, Wall, LeaderboardEntry | game-client | game-server |
