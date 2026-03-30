---
description: Многопользовательский 2D top-down шутер — браузерная аркада с тремя классами (Снайпер, Танк, Штурмовик), fog of war, реалтайм мультиплеером через Socket.IO, визуальными эффектами и базовыми аккаунтами. — проектирование распределения ответственностей между сервисами. — план тестов.
standard: specs/.instructions/analysis/plan-test/standard-plan-test.md
standard-version: v1.4
index: specs/analysis/README.md
parent: design.md
children: []
status: RUNNING
milestone: v0.1.0
---

# 0002: Multiplayer 2d shooter — Plan Tests

## Резюме

Plan Tests охватывает 3 сервиса: **game-client** (браузерный Vue 3 клиент), **game-server** (авторитетный Node.js + Socket.IO сервер), **auth** (Node.js + Express + PostgreSQL). Всего **70 TC-N**: 18 per-service для game-client, 20 per-service для game-server, 20 per-service для auth, 12 системных тест-сценариев. Покрыто **все 12 STS-N** из Design и **все 31 REQ-N** из Discussion.

**Типы тестов (оценка применимости):**
- **unit** — применяется: изолированная логика сервисов (коллизии, валидация, JWT, ray-casting, кулдауны).
- **integration** — применяется: взаимодействие game-server с in-memory state, auth с PostgreSQL, rate limiting.
- **e2e** — применяется: кросс-сервисные сценарии через Socket.IO + REST (STS-1..STS-9, STS-11, STS-12).
- **load** — применяется: нагрузочный тест 10 игроков, 60с (STS-10, REQ-22, REQ-27).
- **smoke** — **не применяется в v0.1.0**: нет деплоя на staging/prod в данной фазе. Smoke-тесты добавляются при появлении инфраструктуры деплоя.

**Ключевые тестовые решения:**
- Для game-client (браузерный клиент) unit-тесты охватывают алгоритм ray-casting (fog of war) и логику кулдаунов — важные области с потенциальным расхождением с сервером.
- Для game-server — unit-тесты PhysicsEngine (коллизии AABB + circle) и TickLoop (tick rate 20 tps), integration-тесты полного игрового цикла в памяти.
- E2E-тесты поднимают все 3 сервиса через docker-compose (реальные Socket.IO соединения, реальная PostgreSQL).
- Стратегия мокирования следует `specs/docs/.system/testing.md`: unit мокает всё внешнее, integration — реальные хранилища + мок других сервисов, e2e — всё реальное.

## SVC-1: game-client

### Acceptance-сценарии

| ID | Описание | Тип | Источник | Данные |
|----|----------|-----|----------|--------|
| TC-1 | При инициализации приложения генерируется анонимный `guestId` (UUID) и сохраняется в sessionStorage; при повторной инициализации используется тот же guestId в пределах сессии | unit | REQ-13, SVC-1 § 4 | guest_session |
| TC-2 | Игрок нажимает «Играть как гость» — Socket.IO клиент подключается к game-server с guestId без JWT cookie; соединение устанавливается и приходит событие `gameState` | integration | REQ-13, INT-1 | guest_session |
| TC-3 | После получения `gameState` отображается экран выбора класса (ClassSelectScreen) с тремя опциями: Снайпер, Танк, Штурмовик | unit | REQ-2, SVC-1 § 4 | game_state_snapshot |
| TC-4 | Игрок выбирает класс и отправляет событие `playerJoin({class, name})` — рендеринг игрового поля начинается, HUD отображает кулдаун способности | unit | REQ-2, SVC-1 § 2 | player_join_sniper |
| TC-5 | Нажатие WASD формирует событие `playerMove({x, y, angle})` и отправляется с throttle ~20/сек; повторные нажатия в пределах 50ms объединяются в одно событие | unit | REQ-26, SVC-1 § 2 | player_move_event |
| TC-6 | Клик ЛКМ формирует событие `playerShoot({x, y, angle, type: "normal"})` и отправляется на сервер; снаряд визуально появляется на клиенте до подтверждения сервера | unit | REQ-3, SVC-1 § 2 | player_shoot_normal |
| TC-7 | Снайпер зажимает ПКМ — viewport масштабируется (zoom ×1.6), прицельная рамка меняется; отпускание ПКМ возвращает нормальный масштаб | unit | REQ-4, SVC-1 § 2 | player_class_sniper |
| TC-8 | Снайпер нажимает Q при готовом кулдауне — событие `playerAbility({class: "sniper"})` отправляется, индикатор кулдауна на HUD запускает обратный отсчёт 5 секунд | unit | REQ-4, SVC-1 § 2 | player_ability_sniper |
| TC-9 | Танк нажимает Q — клиент показывает индикатор зарядки 1 секунду, затем отправляет `playerAbility({class: "tank"})`; кулдаун HUD запускает отсчёт 5 секунд | unit | REQ-5, SVC-1 § 2 | player_ability_tank |
| TC-10 | Штурмовик нажимает Q — `playerAbility({class: "assault"})` отправляется мгновенно, кулдаун HUD запускает отсчёт 3 секунды | unit | REQ-6, SVC-1 § 2 | player_ability_assault |
| TC-11 | Ray-casting алгоритм (useFogOfWar) корректно вычисляет полигон видимости: точки за стеной не входят в полигон; граничные вершины стен включаются; открытая область полностью видима | unit | REQ-7, SVC-1 § 5 | fog_map_with_walls |
| TC-12 | При получении `gameStateDelta` Pinia store обновляется, позиции игроков интерполируются между тиками; SVG-слой перерисовывает позиции игроков, HP-бары и снаряды | unit | REQ-8, SVC-1 § 4 | game_state_delta |
| TC-13 | Получение события `playerHit` от сервера вызывает визуальный эффект (screen shake, частицы на Canvas front); HP-бар затронутого игрока обновляется | unit | REQ-12, SVC-1 § 4 | player_hit_event |
| TC-14 | Получение `playerDied` для локального игрока показывает DeathOverlay с таймером 30 секунд; кнопка «Возродиться» неактивна первые 30 секунд, затем активируется с выбором класса | unit | REQ-9, SVC-1 § 4 | player_death_event |
| TC-15 | Получение `playerLeft({playerId})` удаляет соответствующий SVG-элемент игрока с карты | unit | REQ-21, SVC-1 § 4 | player_left_event |
| TC-16 | Leaderboard на Canvas front обновляется при каждом `gameStateDelta` с корректной сортировкой по kills | unit | REQ-10, SVC-1 § 4 | leaderboard_state |
| TC-17 | Viewport (800×600) центрируется на позиции локального игрока и плавно перемещается вместе с ним при получении обновлений позиции; позиция камеры ограничена границами карты 2400×1800 | unit | REQ-20, SVC-1 § 4 | viewport_movement |
| TC-18 | Нажатие кнопки Fullscreen на HUD вызывает Fullscreen API и масштабирует viewport на весь экран; повторное нажатие возвращает оконный режим | unit | REQ-17, SVC-1 § 2 | fullscreen_toggle |
| TC-71 | При инициализации игрового экрана создаются 3 слоя рендеринга: Canvas behind (z:0, трейлы), SVG (z:1, игровые объекты), Canvas front (z:2, эффекты); каждый слой имеет корректный z-index и размеры viewport | unit | REQ-11, SVC-1 § 5 | render_layers_init |

### Тестовые данные

| Fixture | Описание | Поля |
|---------|----------|------|
| guest_session | Гостевая сессия с анонимным ID | guestId: "a1b2c3d4-e5f6-7890-abcd-ef1234567890", storage: "sessionStorage" |
| game_state_snapshot | Полный снимок игрового состояния от сервера | players: [{id: "p1", name: "Player1", class: "sniper", x: 400, y: 300, angle: 0, hp: 100, maxHp: 100}], walls: [{x: 200, y: 100, width: 80, height: 200}] |
| player_join_sniper | Событие playerJoin для класса Снайпер | class: "sniper", name: "TestSniper" |
| player_move_event | Событие движения игрока | x: 450, y: 320, angle: 1.57 |
| player_shoot_normal | Событие обычного выстрела | x: 450, y: 320, angle: 0.5, type: "normal" |
| player_class_sniper | Состояние игрока-снайпера | class: "sniper", hp: 100, maxHp: 100, speed: 4, abilityCooldown: 0 |
| player_ability_sniper | Событие способности снайпера | class: "sniper" |
| player_ability_tank | Событие способности танка | class: "tank" |
| player_ability_assault | Событие способности штурмовика | class: "assault" |
| fog_map_with_walls | Карта с 3 стенами для теста ray-casting | playerPos: {x: 400, y: 300}, walls: [{x: 300, y: 200, width: 100, height: 50}, {x: 500, y: 250, width: 80, height: 100}], mapSize: {w: 2400, h: 1800} |
| game_state_delta | Дельта состояния за один тик | players: [{id: "p1", x: 405, y: 302, hp: 90}], projectiles: [{id: "proj1", ownerId: "p2", x: 350, y: 280, angle: 0.2, type: "normal"}], leaderboard: [{id: "p2", name: "Player2", kills: 1}] |
| player_hit_event | Событие попадания снаряда | victimId: "p1", damage: 10, newHp: 90, attackerId: "p2" |
| player_death_event | Событие смерти игрока | victimId: "p1", killerId: "p2" |
| player_left_event | Событие отключения игрока | playerId: "p3" |
| leaderboard_state | Состояние таблицы лидеров | entries: [{id: "p2", name: "Player2", kills: 3}, {id: "p1", name: "Player1", kills: 1}] |
| viewport_movement | Данные для теста камеры | playerPos: {x: 1200, y: 900}, mapSize: {w: 2400, h: 1800}, viewportSize: {w: 800, h: 600} |
| fullscreen_toggle | Состояние fullscreen | isFullscreen: false |
| render_layers_init | Начальная конфигурация 3 слоёв рендеринга | layers: [{type: "canvas", zIndex: 0, id: "behind"}, {type: "svg", zIndex: 1, id: "objects"}, {type: "canvas", zIndex: 2, id: "front"}], width: 800, height: 600 |

## SVC-2: game-server

### Acceptance-сценарии

| ID | Описание | Тип | Источник | Данные |
|----|----------|-----|----------|--------|
| TC-19 | Новый Socket.IO клиент подключается — сервер создаёт `PlayerState` и отправляет `gameState` с текущими игроками и стенами; broadcast `playerSpawned` остальным | integration | REQ-1, SVC-2 § 4 | new_connection |
| TC-20 | Клиент подключается с валидным JWT в cookie — сервер верифицирует токен и привязывает `userId` к `PlayerState`; клиент без JWT получает гостевой режим с `guestId` | integration | REQ-13, SVC-2 § 5 | connection_with_jwt |
| TC-21 | Клиент подключается с истёкшим JWT — сервер отклоняет JWT верификацию, соединение устанавливается в гостевом режиме (не блокируется) | unit | SVC-2 § 5, INT-1 | expired_jwt |
| TC-22 | Tick loop выполняет итерацию каждые 50ms (20 tps); за 1 секунду происходит ровно 20 тиков; время между тиками не превышает 55ms | integration | REQ-28, SVC-2 § 4 | tick_loop_config |
| TC-23 | PhysicsEngine: снаряд достигает AABB-прямоугольника стены — коллизия обнаруживается, снаряд уничтожается, урон не начисляется | unit | REQ-3, SVC-2 § 5 | projectile_wall_collision |
| TC-24 | PhysicsEngine: снаряд достигает circle-хитбокса игрока — коллизия обнаруживается, урон 10 начисляется, HP обновляется; broadcast `playerHit({victimId, damage: 10, newHp, attackerId})` | unit | REQ-18, REQ-19, SVC-2 § 5 | projectile_player_collision |
| TC-25 | Снайперский снаряд (type: "sniper") наносит урон 20 при попадании; скорость снаряда составляет 56 px/frame | unit | REQ-4, SVC-2 § 9 | sniper_projectile |
| TC-26 | Способность лазера Танка: через 1 секунду зарядки выполняется ray-cast, все игроки на луче получают урон ×3 от базового; кулдаун устанавливается 5 секунд; broadcast `playerHit` для каждого задетого | unit | REQ-5, SVC-2 § 4 | tank_laser_ability |
| TC-27 | Штурмовик выполняет dash: позиция смещается на 150px в направлении движения; кулдаун 3 секунды; коллизии со стенами проверяются — dash не проходит сквозь стены | unit | REQ-6, SVC-2 § 4 | assault_dash_ability |
| TC-28 | Кулдаун способности: повторный `playerAbility` до истечения кулдауна игнорируется сервером (не вызывает эффекта и не сбрасывает таймер) | unit | REQ-4, REQ-5, REQ-6, SVC-2 § 4 | ability_on_cooldown |
| TC-29 | HP игрока достигает 0 — сервер фиксирует смерть, начисляет kill убийце (+1), обновляет leaderboard, отправляет broadcast `playerDied({victimId, killerId})` | integration | REQ-9, REQ-10, SVC-2 § 4 | player_death_scenario |
| TC-30 | После `playerRespawn` игрок появляется на spawn-точке с полным HP согласно классу (Снайпер: 100, Танк: 200, Штурмовик: 100); broadcast `playerSpawned` всем клиентам | unit | REQ-2, REQ-9, SVC-2 § 4 | player_respawn_sniper |
| TC-31 | Скорость Танка составляет 3 px/tick (базовая 4 × 0.75); скорость Штурмовика — 4.8 px/tick (базовая 4 × 1.2); скорость Снайпера — 4 px/tick | unit | REQ-25, REQ-26, SVC-2 § 9 | class_speeds |
| TC-32 | Максимальное количество игроков 20: при попытке 21-го подключиться сервер отклоняет соединение или переводит в режим ожидания | unit | REQ-27, SVC-2 § 1 | max_players_reached |
| TC-33 | Disconnect: Socket.IO событие `disconnect` — `PlayerState` удаляется из gameState; broadcast `playerLeft({playerId})` остальным; рассчитывается time_played | integration | REQ-21, SVC-2 § 4 | player_disconnect |
| TC-34 | Disconnect авторизованного игрока: после удаления из gameState выполняется `POST /internal/match-result` к auth-сервису с kills, deaths, timePlayed; гостевой disconnect не вызывает запрос | integration | SVC-2 § 4, INT-3 | authorized_disconnect |
| TC-35 | Retry при недоступности auth: если `POST /internal/match-result` возвращает ошибку, сервер повторяет запрос до 3 раз с backoff (1s, 2s, 4s); после исчерпания попыток игра не блокируется | integration | SVC-2 § 4, INT-3 | auth_retry_scenario |
| TC-36 | Concurrent connections: 20 клиентов подключаются одновременно — все получают корректный `gameState`; нет race condition при создании `PlayerState` | load | REQ-27, SVC-2 § 1 | concurrent_20_players |
| TC-37 | Disconnect во время использования способности: если клиент отключается в момент зарядки лазера — способность отменяется, gameState не содержит «зависших» снарядов или эффектов | unit | SVC-2 § 4, INT-1 | disconnect_during_ability |
| TC-38 | `gameStateDelta` broadcast всем 20 подключённым клиентам каждые 50ms; задержка формирования дельты не превышает 10ms | load | REQ-28, SVC-2 § 4 | tick_broadcast_load |

### Тестовые данные

| Fixture | Описание | Поля |
|---------|----------|------|
| new_connection | Данные нового подключения без JWT | socketId: "sock_abc123", guestId: "g1234567-89ab-cdef-0123-456789abcdef", cookie: null |
| connection_with_jwt | Данные подключения с валидным JWT | socketId: "sock_def456", userId: "550e8400-e29b-41d4-a716-446655440000", jwt: "eyJhbGciOiJIUzI1NiJ9.valid.signature", cookie: "token=<JWT>" |
| expired_jwt | JWT с истёкшим сроком действия | jwt: "eyJhbGciOiJIUzI1NiJ9.expired.signature", exp: 1700000000 (прошедший timestamp) |
| tick_loop_config | Конфигурация tick loop | tickRate: 20, intervalMs: 50, maxJitterMs: 5 |
| projectile_wall_collision | Снаряд, летящий в стену | projectile: {id: "proj1", ownerId: "p1", x: 295, y: 150, angle: 3.14, speed: 16, damage: 10, type: "normal"}, wall: {x: 300, y: 100, width: 80, height: 200} |
| projectile_player_collision | Снаряд, летящий в игрока | projectile: {id: "proj2", ownerId: "p2", x: 398, y: 298, angle: 0.1, speed: 16, damage: 10, type: "normal"}, target: {id: "p1", x: 400, y: 300, hp: 100, radius: 16} |
| sniper_projectile | Снайперский снаряд | projectile: {id: "proj3", ownerId: "p1", x: 100, y: 300, angle: 0, speed: 56, damage: 20, type: "sniper"} |
| tank_laser_ability | Данные лазерной способности Танка | tankState: {id: "p1", x: 400, y: 300, angle: 0, class: "tank"}, targets: [{id: "p2", x: 600, y: 300, hp: 100}], walls: [{x: 800, y: 250, width: 50, height: 100}] |
| assault_dash_ability | Данные dash Штурмовика | assaultState: {id: "p1", x: 400, y: 300, angle: 0, class: "assault"}, expectedPos: {x: 550, y: 300} |
| ability_on_cooldown | Состояние игрока с активным кулдауном | playerId: "p1", class: "sniper", abilityCooldown: 3.2 (секунды осталось) |
| player_death_scenario | Ситуация, когда HP достигает 0 | victim: {id: "p1", x: 400, y: 300, hp: 5, class: "sniper"}, projectile: {damage: 10, ownerId: "p2"} |
| player_respawn_sniper | Данные для теста респауна Снайпера | class: "sniper", expectedHp: 100, spawnPoints: [{x: 200, y: 150}, {x: 2200, y: 1650}] |
| class_speeds | Конфигурация скоростей классов | sniper: {speed: 4}, tank: {speed: 3}, assault: {speed: 4.8} |
| max_players_reached | 20 подключённых игроков | currentPlayers: 20, newSocketId: "sock_extra" |
| player_disconnect | Отключение гостевого игрока | playerId: "p3", guestId: "g3333...", userId: null, kills: 2, deaths: 1, joinedAt: "2026-03-30T10:00:00Z" |
| authorized_disconnect | Отключение авторизованного игрока | playerId: "p4", userId: "550e8400-e29b-41d4-a716-446655440001", kills: 5, deaths: 2, timePlayed: 300 |
| auth_retry_scenario | Сценарий недоступности auth | userId: "550e8400-e29b-41d4-a716-446655440002", kills: 3, deaths: 1, timePlayed: 180, authStatus: 503 |
| concurrent_20_players | 20 одновременных подключений | players: array[20] с уникальными socketId и guestId |
| disconnect_during_ability | Disconnect в процессе зарядки лазера | playerId: "p1", class: "tank", abilityState: "charging", chargeProgress: 0.6 |
| tick_broadcast_load | Нагрузочный сценарий broadcast | activePlayers: 20, tickIntervalMs: 50, testDurationMs: 60000 |

## SVC-3: auth

### Acceptance-сценарии

| ID | Описание | Тип | Источник | Данные |
|----|----------|-----|----------|--------|
| TC-39 | `POST /api/v1/auth/register` с валидным username (3–20 символов `[a-zA-Z0-9_]`) и паролем (min 6) — ответ 201 с `{id, username}`, запись в `users` и `player_stats` (нули) создаётся транзакционно | integration | REQ-16, SVC-3 § 4 | valid_register |
| TC-40 | `POST /api/v1/auth/register` с username длиной 2 символа — ответ 422 с `VALIDATION_ERROR`; запись в БД не создаётся | unit | REQ-29, SVC-3 § 2 | register_username_too_short |
| TC-41 | `POST /api/v1/auth/register` с username содержащим запрещённые символы (например, "user@name") — ответ 422 с `VALIDATION_ERROR` | unit | REQ-29, SVC-3 § 2 | register_invalid_chars |
| TC-42 | `POST /api/v1/auth/register` с паролем длиной 5 символов — ответ 422 с `VALIDATION_ERROR` | unit | REQ-29, SVC-3 § 2 | register_password_too_short |
| TC-43 | `POST /api/v1/auth/register` с уже занятым username — ответ 409 с `CONFLICT`; повторная запись в `users` не создаётся | integration | REQ-23, SVC-3 § 4 | duplicate_username |
| TC-44 | `POST /api/v1/auth/login` с корректными credentials — ответ 200 с `{id, username}` и Set-Cookie `token=<JWT>; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400` | integration | REQ-14, SVC-3 § 4 | valid_login |
| TC-45 | `POST /api/v1/auth/login` с неверным паролем — ответ 401 с `UNAUTHORIZED` (тот же ответ, что и для несуществующего пользователя — user enumeration prevention) | unit | REQ-14, SVC-3 § 9 | invalid_password |
| TC-46 | `POST /api/v1/auth/login` с несуществующим username — ответ 401 с `UNAUTHORIZED` (идентичен ответу с неверным паролем) | unit | REQ-14, SVC-3 § 9 | nonexistent_user |
| TC-47 | Пароль пользователя хранится в `users.password_hash` только в bcrypt-хешированном виде (60 символов); открытый пароль не присутствует ни в одном поле таблицы и не возвращается в ответах | integration | REQ-24, SVC-3 § 9 | valid_register |
| TC-48 | `POST /api/v1/auth/logout` очищает JWT cookie: ответ 200, Set-Cookie с `Max-Age=0`; повторный вызов без cookie возвращает 200 (идемпотентен) | integration | REQ-30, SVC-3 § 2 | valid_login |
| TC-49 | `GET /api/v1/auth/me` с валидным JWT cookie — ответ 200 с `{id, username, stats: {kills, deaths, timePlayed}}` | integration | REQ-15, SVC-3 § 2 | valid_login |
| TC-50 | `GET /api/v1/auth/me` без cookie или с невалидным JWT — ответ 401 с `UNAUTHORIZED` | unit | REQ-14, SVC-3 § 2 | invalid_jwt_cookie |
| TC-51 | `POST /internal/match-result` с корректным `X-Internal-Secret` и валидным `userId` — статистика атомарно инкрементируется (`kills += kills`, `deaths += deaths`, `time_played += timePlayed`), ответ 200 | integration | REQ-15, SVC-3 § 4 | match_result_payload |
| TC-52 | `POST /internal/match-result` с неверным `X-Internal-Secret` — ответ 401; статистика не изменяется | unit | SVC-3 § 2, INT-3 | match_result_invalid_secret |
| TC-53 | `POST /internal/match-result` с несуществующим `userId` — ответ 404 с `NOT_FOUND`; статистика не изменяется | unit | SVC-3 § 2, INT-3 | match_result_unknown_user |
| TC-54 | Rate limiting: 6 попыток `POST /api/v1/auth/login` с одного IP за 60 секунд — 7-я попытка возвращает 429 с `RATE_LIMITED`; после истечения окна лимит сбрасывается | integration | REQ-31, SVC-3 § 5 | rate_limit_burst |
| TC-55 | Rate limiting на `/register`: аналогичный лимит применяется к `POST /api/v1/auth/register` с одного IP | integration | REQ-31, SVC-3 § 5 | rate_limit_burst_register |
| TC-56 | Параллельные `POST /internal/match-result` для одного userId от двух разных game-server процессов — оба запроса успешны, итоговая статистика равна сумме обоих (нет race condition благодаря Prisma increment) | integration | SVC-3 § 9, INT-3 | concurrent_match_results |
| TC-57 | JWT содержит claims `{sub: userId, username}` и срок действия 24 часа; истёкший токен не принимается middleware `jwtAuth.ts` | unit | SVC-3 § 4, INT-2 | valid_login |
| TC-58 | `GET /api/v1/auth/me` после создания аккаунта (нет матчей) возвращает `stats: {kills: 0, deaths: 0, timePlayed: 0}` | integration | REQ-15, SVC-3 § 4 | valid_register |

### Тестовые данные

| Fixture | Описание | Поля |
|---------|----------|------|
| valid_register | Корректные данные для регистрации | username: "player_one", password: "secure123" |
| register_username_too_short | Username слишком короткий | username: "ab", password: "secure123" |
| register_invalid_chars | Username с запрещёнными символами | username: "user@name!", password: "secure123" |
| register_password_too_short | Пароль слишком короткий | username: "validuser", password: "abc12" |
| duplicate_username | Username, уже существующий в БД | username: "existinguser", password: "newpass123" |
| valid_login | Корректные credentials для входа (пользователь создан через register) | username: "player_one", password: "secure123" |
| invalid_password | Корректный username, неверный пароль | username: "player_one", password: "wrongpass" |
| nonexistent_user | Несуществующий username | username: "ghost_user_99", password: "anypass123" |
| invalid_jwt_cookie | Невалидный JWT в cookie | cookie: "token=malformed.jwt.token" |
| match_result_payload | Результат матча для записи статистики | userId: "550e8400-e29b-41d4-a716-446655440000", kills: 5, deaths: 2, timePlayed: 300, secret: "test-internal-secret" |
| match_result_invalid_secret | Запрос с неверным секретом | userId: "550e8400-e29b-41d4-a716-446655440000", kills: 3, deaths: 1, timePlayed: 120, secret: "wrong-secret" |
| match_result_unknown_user | Запрос с несуществующим userId | userId: "00000000-0000-0000-0000-000000000000", kills: 1, deaths: 0, timePlayed: 60 |
| rate_limit_burst | Серия из 7 запросов с одного IP | ip: "127.0.0.1", attempts: 7, intervalMs: 100, username: "player_one", password: "wrongpass" |
| rate_limit_burst_register | Серия из 7 запросов регистрации с одного IP | ip: "127.0.0.1", attempts: 7, intervalMs: 100 |
| concurrent_match_results | Два одновременных запроса match-result | [{ userId: "550e8400...", kills: 3, deaths: 1, timePlayed: 180 }, { userId: "550e8400...", kills: 2, deaths: 3, timePlayed: 120 }] |

## Системные тест-сценарии

| ID | Описание | Тип | Источник | Данные |
|----|----------|-----|----------|--------|
| TC-59 | Гостевой вход: браузерный клиент открывает страницу, нажимает «Играть как гость», выбирает класс «Снайпер» — Socket.IO соединение устанавливается, приходит `gameState`, игрок появляется на карте и начинает получать `gameStateDelta` | e2e | STS-1, REQ-13, INT-1 | e2e_guest_join |
| TC-60 | Регистрация и вход: клиент отправляет POST /register, затем POST /login — JWT устанавливается в httpOnly cookie, GET /me возвращает профиль с нулевой статистикой | e2e | STS-2, REQ-16, REQ-14, INT-2 | e2e_register_login |
| TC-61 | Дублирующийся username: клиент пытается зарегистрироваться с уже занятым логином — ответ 409, форма регистрации показывает сообщение об ошибке | e2e | STS-3, REQ-23, INT-2 | e2e_duplicate_username |
| TC-62 | Rate limiting: 6 неудачных попыток входа с одного IP — 7-я возвращает 429, клиент показывает сообщение «Слишком много попыток» | integration | STS-4, REQ-31, INT-2 | e2e_rate_limit |
| TC-63 | Мультиплеер 2 игрока: два клиента подключаются как гости, первый стреляет в направлении второго — второй клиент получает `gameStateDelta` с обновлённым HP, первый получает `playerHit` broadcast | e2e | STS-5, REQ-8, REQ-18, INT-1 | e2e_two_players |
| TC-64 | Смерть и респаун: HP второго игрока достигает 0 от выстрелов первого — сервер broadcast `playerDied`, клиент второго показывает DeathOverlay с таймером 30с; после `playerRespawn` оба клиента получают `playerSpawned` с полным HP | e2e | STS-6, REQ-9, INT-1 | e2e_death_respawn |
| TC-65 | Disconnect: один из двух подключённых игроков закрывает вкладку — оставшийся клиент получает `playerLeft({playerId})` и игрок исчезает с карты | e2e | STS-7, REQ-21, INT-1 | e2e_disconnect |
| TC-66 | Запись статистики: авторизованный игрок подключается, играет 5 минут (5 kills, 2 deaths), отключается — game-server вызывает POST /internal/match-result; GET /api/v1/auth/me возвращает обновлённую статистику kills: 5, deaths: 2, timePlayed: 300 | integration | STS-8, REQ-15, INT-3 | e2e_stats_record |
| TC-67 | Полный flow: игрок регистрируется, входит, подключается к game-server, убивает одного противника (гостя), отключается — GET /api/v1/auth/me возвращает kills: 1 | e2e | STS-9, REQ-15, INT-1, INT-2, INT-3 | e2e_full_flow |
| TC-68 | Нагрузочный тест: 10 одновременных игроков подключаются и играют 60 секунд — задержка `gameStateDelta` остаётся < 100ms для всех клиентов, FPS клиента не падает ниже 30 | load | STS-10, REQ-22, REQ-27, INT-1 | e2e_load_10_players |
| TC-69 | Q-способности: Снайпер нажимает Q — снайперский снаряд наносит 20 урона цели; Танк заряжает Q 1с и лазер поражает цель на прямой линии; Штурмовик нажимает Q — смещается на 150px; сервер корректно валидирует и broadcast'ит каждый результат | e2e | STS-11, REQ-4, REQ-5, REQ-6, INT-1 | e2e_abilities |
| TC-70 | Fog of war: игрок находится за прямоугольной стеной; его клиент не отображает другого игрока, стоящего за той же стеной; при выходе второго игрока из-за стены — он появляется на экране первого | e2e | STS-12, REQ-7, INT-1 | e2e_fog_of_war |

### Тестовые данные

| Fixture | Описание | Поля |
|---------|----------|------|
| e2e_guest_join | Гость для e2e-теста входа | guestId: "e2e-guest-001", selectedClass: "sniper", name: "E2EGuest" |
| e2e_register_login | Данные для регистрации и входа в e2e | username: "e2e_player", password: "e2etest123" |
| e2e_duplicate_username | Два запроса с одинаковым username | username: "taken_user", password: "pass123", secondPassword: "other456" |
| e2e_rate_limit | Серия запросов для e2e rate limit | ip: "127.0.0.1", username: "e2e_player", wrongPassword: "badpass", attempts: 7 |
| e2e_two_players | Два гостевых клиента для мультиплеер-теста | player1: {guestId: "e2e-p1", class: "assault", name: "P1"}, player2: {guestId: "e2e-p2", class: "sniper", name: "P2"} |
| e2e_death_respawn | Сценарий смерти и респауна | attacker: {class: "assault", bullets: 10}, victim: {class: "sniper", hp: 100}, respawnClass: "tank" |
| e2e_disconnect | Сценарий разрыва соединения | player1: {guestId: "e2e-stay"}, player2: {guestId: "e2e-leave", disconnectAfterMs: 5000} |
| e2e_stats_record | Авторизованный игрок для записи статистики | username: "stats_user", password: "statspass1", kills: 5, deaths: 2, playDurationMs: 300000 |
| e2e_full_flow | Полный сценарий: регистрация → игра → статистика | username: "full_flow_user", password: "fullflow1", guestOpponentId: "e2e-opponent" |
| e2e_load_10_players | Нагрузочный сценарий 10 игроков | playerCount: 10, testDurationMs: 60000, maxLatencyMs: 100, minFps: 30, actionIntervalMs: 100 |
| e2e_abilities | Два игрока для теста Q-способностей | attacker: {class: "sniper", position: {x: 400, y: 300}}, target: {class: "tank", position: {x: 600, y: 300}, hp: 200} |
| e2e_fog_of_war | Позиции игроков относительно стены | observer: {x: 200, y: 300}, hidden_player: {x: 650, y: 300}, wall: {x: 400, y: 200, width: 50, height: 200} |

## Матрица покрытия

| Источник | TC |
|----------|----|
| REQ-1 | TC-19 |
| REQ-2 | TC-3, TC-4, TC-30 |
| REQ-3 | TC-6, TC-23 |
| REQ-4 | TC-8, TC-25, TC-69 |
| REQ-5 | TC-9, TC-26, TC-69 |
| REQ-6 | TC-10, TC-27, TC-69 |
| REQ-7 | TC-11, TC-70 |
| REQ-8 | TC-12, TC-63 |
| REQ-9 | TC-14, TC-29, TC-30, TC-64 |
| REQ-10 | TC-16, TC-29 |
| REQ-11 | TC-12, TC-71 |
| REQ-12 | TC-13 |
| REQ-13 | TC-1, TC-2, TC-20, TC-59 |
| REQ-14 | TC-44, TC-45, TC-46, TC-50, TC-57, TC-60 |
| REQ-15 | TC-49, TC-51, TC-58, TC-66, TC-67 |
| REQ-16 | TC-39, TC-60 |
| REQ-17 | TC-18 |
| REQ-18 | TC-24, TC-63 |
| REQ-19 | TC-24 |
| REQ-20 | TC-17 |
| REQ-21 | TC-15, TC-33, TC-65 |
| REQ-22 | TC-68 |
| REQ-23 | TC-43, TC-61 |
| REQ-24 | TC-47 |
| REQ-25 | TC-31 |
| REQ-26 | TC-5, TC-31 |
| REQ-27 | TC-32, TC-36, TC-68 |
| REQ-28 | TC-22, TC-38 |
| REQ-29 | TC-40, TC-41, TC-42 |
| REQ-30 | TC-48 |
| REQ-31 | TC-54, TC-55, TC-62 |
| STS-1 | TC-59 |
| STS-2 | TC-60 |
| STS-3 | TC-61 |
| STS-4 | TC-62 |
| STS-5 | TC-63 |
| STS-6 | TC-64 |
| STS-7 | TC-65 |
| STS-8 | TC-66 |
| STS-9 | TC-67 |
| STS-10 | TC-68 |
| STS-11 | TC-69 |
| STS-12 | TC-70 |

## Блоки тестирования

| BLOCK | TC | Сервисы | Dev BLOCK |
|-------|----|---------|-----------|
| BLOCK-1 | TC-1..TC-18, TC-71 | SVC-1: game-client | BLOCK-1 |
| BLOCK-2 | TC-19..TC-38 | SVC-2: game-server | BLOCK-2 |
| BLOCK-3 | TC-39..TC-58 | SVC-3: auth | BLOCK-3 |
| BLOCK-4 | TC-59..TC-70 | SVC-1, SVC-2, SVC-3 | BLOCK-4 |

## Предложения

_Все предложения обработаны._

## Отвергнутые предложения

| ID | Предложение | Причина отклонения |
|----|-------------|-------------------|
| PROP-2 | Согласованность с testing.md — расхождение Python vs TypeScript | Информационное, testing.md — визуализация чужого проекта, не влияет на покрытие |
