# Backend API — справочник

Источник: https://github.com/IrkutskiyUtconos/backend_for_smart_home (ветка `main`, файлы `app/`).
FastAPI, базовый префикс **`/api/v1`**, интерактивная документация **`/docs`**, health-check **`/api/v1/health`** (без авторизации).

Всего реализовано **168 REST-эндпоинтов** + 1 WebSocket. Разбивка: auth 9, users 16, devices 23, alarms 24, access 26, requests 8, chats 25, billing 14, misc 23.

---

## 1. Общие правила обмена

### Авторизация
- `POST /api/v1/auth/login` → `{"access_token", "refresh_token", "token_type": "bearer", "expires_in"}` + `user`.
- Все остальные запросы: заголовок `Authorization: Bearer <access_token>`.
- `access` живёт `ACCESS_TTL_MIN` минут, `refresh` — `REFRESH_TTL_DAYS` дней; ротация через `POST /auth/refresh`.
- Роли: `admin`, `concierge`, `support`, `staff`, `resident`, `panel`, `member` (член семьи с правами), `family`. Ограничения ролей проверяются зависимостью `roles(...)`; доступ к квартире — `flat_access` (жилец только к своей, `owner_only` для некоторых действий).

### Формат ошибки (единый для всех статусов)
```json
{ "error": { "code": "unauthorized", "message": "Нужна авторизация" } }
```
Коды по статусам: 400 `bad_request`, 401 `unauthorized`, 403 `forbidden`, 404 `not_found`, 409 `conflict`, 422 `validation_error`. Специфические: `invalid_credentials`, `user_blocked`, `token_expired`, `invalid_token`, `exists`, `forbidden`, `not_found`.

### Тела запросов
JSON, строго по Pydantic-моделям из `app/schemas.py`. Неизвестные/невалидные поля → 422 с тем же форматом `error`. Даты в телах — ISO 8601 (`"2026-11-24T10:00:00+00:00"`), период биллинга — строка `"2026-11"`.

### Ответы
- Обычный объект или массив в поле `items`.
- Пагинация курсором: `{"items": [...], "next_cursor": "123" | null}`. Параметры `?limit=...&cursor=...`, сортировка по убыванию id, `next_cursor` = id последней записи.
- Все даты в ответах — ISO 8601 UTC (`iso()` из `app/utils.py`), `null` если отсутствует.
- `true` вместо对象是 `{ "ok": true }`.
- Асинхронные команды (202): `{"command_id": "...", "status": "..."}`; финальный результат приходит по WebSocket событием `command.result`.
- Файлы: `POST /files` — `multipart/form-data`, ответ `file_dict`; `GET /files/{id}` — бинарник; счёты/чеки — `application/pdf`, выгрузка — `text/csv`.

### Сериализаторы ответов (`app/serializers.py`)
| Объект | Поля |
|---|---|
| `user_dict` | `id, login, name, phone, role, is_blocked, avatar_id, created_at` |
| `apartment_dict` | `id, number, building_id, entrance_id, is_virtual, balance`; в `detail` ещё `residents[], vehicles[], parking_spots[]` |
| `device_dict` | `id, zone, type, name, board_id, apartment_id, room_id, online, state, last_seen` |
| `board_dict` | `id, online, fw, ip, rssi, uptime, last_seen` |
| `command_dict` | `command_id, device_id, action, params, status, error, created_at, finished_at` |
| `alarm_dict` | `id, type, level, zone, device_id, apartment_id, status, data, auto_actions, created_at, acked_by, acked_at, resolved_at, incident_id` |
| `incident_dict` | `id, title, description, building_id, level, status, assignee_id, deadline, alarm_id, created_at, resolved_at`; в `detail` ещё `comments[], alarms[]` |
| `scenario_dict` | `id, apartment_id, name, icon, builtin, actions` |
| `automation_dict` | `id, apartment_id, name, trigger, conditions, actions, enabled, last_run` |
| `key_dict` | `id, uid, type, user_id, vehicle_id, status, created_at` |
| `pass_dict` | `id, apartment_id, type, guest_name, car_number, valid_from, valid_to, one_time, status, created_by, created_at` |
| `spot_dict` | `id, type, apartment_id, occupied, ev_status` |
| `call_dict` | `id, apartment_id, user_id, reason, status, created_at, accepted_at, closed_at` |
| `request_dict` | `id, category_id, category, apartment_id, description, status, assignee_id, deadline, chat_id, created_by, created_at, closed_at, rating, photos[]`; в `detail` ещё `history[]` |
| `message_dict` | `id, chat_id, author_id, text, attachments[], reply_to, system, pinned, deleted, created_at` |
| `chat_dict` | `id, type, subject, apartment_id, building_id, request_id, ticket_status, assignee_id, unread, members[], last_message, rating, created_at, updated_at` |
| `invoice_dict` | `id, apartment_id, period, amount, items, status, created_at, paid_at` |
| `payment_dict` | `payment_id, invoice_id, apartment_id, amount, status, provider, receipt_url, created_at` |
| `announcement_dict` | `id, title, text, scope, target_id, priority, author_id, created_at, read` |
| `notification_dict` | `id, kind, title, body, data, read, created_at` |
| `parcel_dict` | `id, apartment_id, description, status, received_by, created_at, handed_at` |
| `file_dict` | `id, url, filename, content_type, size` |

---

## 2. Авторизация и профиль (`auth.py`)

| Метод | Путь | Тело | Ответ |
|---|---|---|---|
| POST | `/auth/login` | `{login, password}` | токены + `user` (`user_dict`) |
| POST | `/auth/refresh` | `{refresh_token}` | новые токены (ротация) |
| POST | `/auth/logout` | `{refresh_token}` | `{ok: true}` |
| POST | `/auth/panel/pair` | `{code}` | токены + `apartment_id` |
| GET | `/me` | — | `user_dict` + `apartment_ids: number[]` |
| PATCH | `/me` | `{name?, phone?, avatar_id?}` | `user_dict` |
| PUT | `/me/push-token` | `{token, platform?}` | `{ok: true}` |
| GET | `/me/notification-settings` | — | `{settings: {...}}` (только `resident`) |
| PUT | `/me/notification-settings` | `{settings: {}}` | `{ok: true}` |

**Важно для фронтенда:** публичной регистрации нет. `POST /users` доступен только `admin`. Для `SignUpPage` нужно либо добавить отдельный эндпоинт на бэкенде, либо создавать пользователя через админа.

Демо-аккаунты из README: `admin/admin123`, `concierge/concierge123`, `support1/support123`, `staff1/staff123`, `resident/resident123`, `family/family123`, `residentN/demo1234`.

---

## 3. Пользователи, квартиры (`users.py`)

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| GET | `/users` | `?role=&q=&limit=&cursor=` | `{items: user_dict[], next_cursor}` |
| POST | `/users` | `{login, password, name, role="resident", phone?}` (admin) | `user_dict` |
| GET | `/users/{user_id}` | — | `user_dict` |
| PATCH | `/users/{user_id}` | `{name?, phone?, role?, is_blocked?, password?}` | `user_dict` |
| POST | `/apartments/{apt_id}/members` | `{user_id? \| login,password,name?, permissions}` | `{user_id, apartment_id, role, permissions}` |
| PATCH | `/apartments/{apt_id}/members/{user_id}` | `{permissions: {}}` | `{ok: true, permissions}` |
| DELETE | `/apartments/{apt_id}/members/{user_id}` | — | `{ok: true}` |
| GET | `/buildings` | — | `{items: [{id, name, entrances: [{id, number}]}]}` |
| GET | `/apartments` | `?building_id=&q=&limit=&cursor=` | `{items: apartment_dict[], next_cursor}` |
| POST | `/apartments` | `{number, building_id, entrance_id?, is_virtual?}` (admin) | `apartment_dict` detail |
| GET | `/apartments/{apt_id}` | — | `apartment_dict` detail |
| GET | `/apartments/{apt_id}/rooms` | — | `{items: [{id, name, devices: device_dict[]}]}` |
| POST | `/apartments/{apt_id}/panel-code` | — (admin) | `{code, qr_content: "district-panel:<code>", expires_in: 600}` |
| GET | `/apartments/{apt_id}/vehicles` | — | `{items: vehicle_dict[]}` |
| POST | `/apartments/{apt_id}/vehicles` | `{plate, brand?}` | `vehicle_dict` |
| DELETE | `/vehicles/{vehicle_id}` | — | `{ok: true}` |

Права члена семьи по умолчанию: `{"devices": true, "security": false, "passes": true, "billing": false, "requests": true, "scenarios": true}`.

---

## 4. Устройства, охрана, сценарии (`devices.py`)

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| GET | `/apartments/{apt_id}/state` | — | `{apartment_id, devices[], security: {armed, open[]}, alarms[]}` — всё состояние квартиры одним запросом |
| GET | `/district/state` | — | `{entrance[], gate[], parking[], yard[], water[], parking_spots[], parking_free, gateway}` |
| GET | `/devices` | `?zone=&apartment_id=&type=&q=&limit=&cursor=` | `{items: device_dict[], next_cursor}` |
| GET | `/devices/{device_id}` | — | `device_dict` |
| PATCH | `/devices/{device_id}` | `{name?, room_id?, apartment_id?}` | `device_dict` |
| GET | `/devices/{device_id}/history` | `?metric=&bucket=raw\|hour\|day&from=&to=` | `{device_id, metric, bucket, points: [{ts, value}]}` |
| POST | `/devices/{device_id}/commands` | `{action, params: {}}` | **202** `{command_id, status}` |
| GET | `/commands/{command_id}` | — | `command_dict` |
| GET | `/boards` | — | `{items: board_dict[]}` |
| POST | `/boards/{board_id}/commands` | `{action, params}` (`reboot`/`ota`/`identify`) | **202** `{command_id, status}` |
| GET | `/apartments/{apt_id}/security` | — | `{armed, open: device_id[], motion: device_id[]}` |
| POST | `/apartments/{apt_id}/security/arm` | `{pin, force?}` | `{armed: true}` |
| POST | `/apartments/{apt_id}/security/disarm` | `{pin}` | `{armed: false}` |
| PUT | `/apartments/{apt_id}/security/pin` | `{old_pin, new_pin}` (4–8 симв., владелец) | `{ok: true}` |
| GET | `/apartments/{apt_id}/scenarios` | — | `{items: scenario_dict[]}` |
| POST | `/apartments/{apt_id}/scenarios` | `{name, icon?, actions: []}` | `scenario_dict` |
| PATCH | `/scenarios/{id}` | `{name?, icon?, actions?}` | `scenario_dict` |
| DELETE | `/scenarios/{id}` | — | `{ok: true}` |
| POST | `/scenarios/{id}/run` | — | `{command_ids: string[]}` |
| GET | `/apartments/{apt_id}/automations` | — | `{items: automation_dict[]}` |
| POST | `/apartments/{apt_id}/automations` | `{name, trigger: {}, conditions: [], actions: [], enabled?}` | `automation_dict` |
| PATCH | `/automations/{id}` | те же поля, все optional | `automation_dict` |
| DELETE | `/automations/{id}` | — | `{ok: true}` |

Пример команды из README: `POST /devices/flat.light-kitchen/commands` с `{"action":"set","params":{"on":true,"brightness":70}}`.

---

## 5. Тревоги, инциденты, вода (`alarms.py`)

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| GET | `/alarms` | `?status=&level=&apartment_id=&limit=&cursor=` | `{items: alarm_dict[], next_cursor}` |
| GET | `/alarms/{id}` | — | `alarm_dict` |
| POST | `/alarms/{id}/ack` | — | `alarm_dict` |
| POST | `/alarms/{id}/false` | — | `alarm_dict` |
| POST | `/alarms/{id}/resolve` | — | `alarm_dict` |
| POST | `/alarms/{id}/escalate` | — (concierge) | `{incident_id}` |
| POST | `/alarms/{id}/seen` | — | `{ok: true}` |
| POST | `/sos` | `?apartment_id=` | `{alarm_id}` |
| POST | `/concierge-calls` | `{apartment_id?, reason}` | `call_dict` |
| GET | `/concierge-calls` | `?status=&limit=` | `{items: call_dict[], next_cursor}` |
| POST | `/concierge-calls/{id}/accept` | — | `call_dict` |
| POST | `/concierge-calls/{id}/close` | — | `call_dict` |
| GET | `/incidents` | `?status=&assignee_id=&limit=&cursor=` | `{items: incident_dict[], next_cursor}` |
| POST | `/incidents` | `{title, description?, building_id?, level="warning"}` | `incident_dict` detail |
| GET | `/incidents/{id}` | — | `incident_dict` detail |
| PATCH | `/incidents/{id}` | `{title?, description?, status?, assignee_id?, deadline?}` | `incident_dict` |
| POST | `/incidents/{id}/comments` | `{text, photo_id?}` | `incident_dict` detail |
| POST | `/incidents/{id}/notify` | `{text}` | `{sent: number}` |
| GET | `/thresholds` | — | `{items: [{metric, warning, critical, direction}]}` |
| PUT | `/thresholds/{metric}` | `{warning, critical, direction="above"}` | `threshold_dict` |
| GET | `/water/state` | — | `{devices: device_dict[], ...}` |
| POST | `/water/pump` | `{on, power?}` | **202** `{command_id, status}` |
| POST | `/water/valve` | `{open}` | **202** `{command_id, status}` |
| GET | `/water/history` | `?from=&to=&bucket=` | `{bucket, points}` |

---

## 6. Доступ, ключи, парковка, двор (`access.py`)

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| POST | `/access/entrance/open` | `{reason?}` | **202** `{command_id, status}` |
| POST | `/access/gate/open` | `{direction="in"}` | **202** `{command_id, status}` |
| GET | `/access/log` | `?type=&apartment_id=&limit=&cursor=` | `{items: [{id, type, reader, ...}], next_cursor}` |
| GET | `/keys` | `?type=&user_id=&limit=&cursor=` | `{items: key_dict[], next_cursor}` |
| POST | `/readers/{device_id}/enroll` | `{timeout=30}` | **202** `{command_id, status}` |
| POST | `/keys` | `{uid, type="rfid", user_id?, vehicle_id?}` | `key_dict` |
| PATCH | `/keys/{id}` | `{status: "active"\|"blocked"}` | `key_dict` |
| DELETE | `/keys/{id}` | — | `{ok: true}` |
| GET | `/passes` | `?date=&status=&q=&limit=&cursor=` | `{items: pass_dict[], next_cursor}` |
| POST | `/passes` | `{type="walk", guest_name, car_number?, valid_from?, valid_to?, one_time?, apartment_id?}` | `pass_dict` |
| GET | `/passes/{id}` | — | `pass_dict` |
| DELETE | `/passes/{id}` | — | `pass_dict` |
| POST | `/passes/{id}/arrived` | — (concierge) | `pass_dict` |
| POST | `/passes/{id}/left` | — | `pass_dict` |
| GET | `/parking/spots` | — | `{items: spot_dict[]}` |
| PATCH | `/parking/spots/{id}` | `{type?, apartment_id?}` | `spot_dict` |
| GET | `/parking/violations` | `?status=&limit=&cursor=` | `{items: violation_dict[], next_cursor}` |
| POST | `/parking/violations/{id}/resolve` | — | `violation_dict` |
| GET | `/parking/stats` | `?from=&to=&bucket=` | `{bucket, points}` |
| GET | `/yard/lighting` | — | `{mode, schedule, night_saving, ...}` |
| PUT | `/yard/lighting` | `{mode="auto", schedule?, night_saving?}` (admin) | конфиг |
| GET | `/yard/bins` | — | `{items: device_dict[]}` |
| POST | `/yard/bins/{device_id}/emptied` | — | `{ok: true}` |
| GET | `/yard/weather` | — | `{state: {}, ts}` |
| GET | `/yard/irrigation` | — | `{mode, soil_threshold, minutes?, ...}` |
| PUT | `/yard/irrigation` | `{mode="auto", soil_threshold?, minutes?}` (admin) | конфиг |

---

## 7. Заявки (`requests.py`)

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| GET | `/request-categories` | — | `{items: [{id, name}]}` |
| GET | `/requests` | `?status=&assignee_id=&apartment_id=&limit=&cursor=` | `{items: request_dict[], next_cursor}` |
| POST | `/requests` | `{category_id, description, photos: string[], apartment_id?}` | `request_dict` detail (чат создаётся автоматически) |
| GET | `/requests/{id}` | — | `request_dict` detail (`history[]`, `photos[]`) |
| PATCH | `/requests/{id}` | `{status?, assignee_id?, deadline?}` | `request_dict` detail |
| POST | `/requests/{id}/photos` | `{file_id, kind="before"\|"after"}` | `request_dict` detail |
| POST | `/requests/{id}/cancel` | — (только `new`) | `request_dict` |
| POST | `/requests/{id}/rating` | `{stars: 1..5, comment?}` | `request_dict` |

---

## 8. Чаты и поддержка (`chats.py`)

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| GET | `/chats` | `?type=&limit=` | `{items: chat_dict[]}` |
| POST | `/chats` | `{type, subject?, apartment_id?}` | `chat_dict` |
| GET | `/chats/{id}` | — | `chat_dict` + дополнительные поля |
| GET | `/chats/{id}/messages` | `?before=<message_id>&limit=50` | `{items: message_dict[], ...}` |
| POST | `/chats/{id}/messages` | `{text?, attachments: string[], reply_to?}` | `message_dict` |
| POST | `/chats/{id}/read` | `{last_message_id}` | `{ok: true}` |
| GET | `/buildings/{building_id}/chat` | — | `{chat_id, ...chat_dict}` |
| POST | `/chats/{id}/messages/{message_id}/pin` | — | `message_dict` |
| DELETE | `/chats/{id}/messages/{message_id}` | — | `{ok: true}` |
| POST | `/chats/{id}/mutes` | `{user_id, until}` | `{ok: true, until}` |
| DELETE | `/chats/{id}/mutes/{user_id}` | — | `{ok: true}` |
| GET | `/support/tickets` | `?status=&assignee=&limit=&cursor=` | `{items: ticket_dict[], next_cursor}` |
| POST | `/support/tickets/{id}/take` | — (support) | `ticket_dict` |
| POST | `/support/tickets/{id}/assign` | `{user_id}` | `ticket_dict` |
| POST | `/support/tickets/{id}/resolve` | — | `ticket_dict` |
| POST | `/support/tickets/{id}/reopen` | — | `ticket_dict` |
| POST | `/support/tickets/{id}/rating` | `{stars, comment?}` | `ticket_dict` |
| POST | `/support/tickets/{id}/to-request` | `{category_id?, description?}` | `request_dict` |
| GET | `/support/templates` | — | `{items: [{id, title, text}]}` |
| POST | `/support/templates` | `{title, text}` | `{id, title, text}` |
| PATCH | `/support/templates/{id}` | `{title?, text?}` | `{id, title, text}` |
| DELETE | `/support/templates/{id}` | — | `{ok: true}` |
| GET | `/support/settings` | — | `{work_from, work_to, tz, auto_reply, auto_assign}` |
| PUT | `/support/settings` | те же поля | `{work_from, work_to, tz, auto_reply, auto_assign}` |
| GET | `/support/stats` | — | `{total, ...}` |

---

## 9. Биллинг (`billing.py`)

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| GET | `/apartments/{apt_id}/meters` | — | `{apartment_id, ...meter_state}` |
| GET | `/meters/readings` | `?apartment_id=&kind=&bucket=&from=&to=` | `{bucket, items}` |
| GET | `/meters/export.csv` | `?apartment_id=&from=&to=` | CSV (`text/csv; charset=utf-8`) |
| GET | `/billing/tariffs` | — | `{water, power, maintenance, garbage}` |
| PUT | `/billing/tariffs` | `{water, power, maintenance, garbage}` (admin) | те же поля |
| POST | `/billing/invoices/generate` | `{period: "2026-11"}` | `{created, invoice_ids: number[]}` |
| GET | `/invoices` | `?apartment_id=&status=&limit=&cursor=` | `{items: invoice_dict[], next_cursor}` |
| GET | `/invoices/{id}` | — | `invoice_dict` + расшифровка |
| GET | `/invoices/{id}/pdf` | — | PDF (`application/pdf`) |
| POST | `/invoices/{id}/pay` | — | `payment_dict` (имя провайдера `MockPaymentProvider`) |
| GET | `/payments` | `?limit=&cursor=` | `{items: payment_dict[], next_cursor}` |
| GET | `/payments/{id}/receipt` | — | PDF |
| GET | `/billing/debtors` | — | `{items: [...]}` |
| POST | `/billing/reminders` | — | `{sent: number}` |

---

## 10. Разное (`misc.py`)

| Метод | Путь | Тело / параметры | Ответ |
|---|---|---|---|
| GET | `/announcements` | `?limit=&cursor=` | `{items: announcement_dict[], next_cursor}` |
| POST | `/announcements` | `{title, text, scope="all", target_id?, priority="normal"}` | `announcement_dict` |
| POST | `/announcements/{id}/read` | — | `{ok: true}` |
| GET | `/announcements/{id}/reads` | — | `{count, ...}` |
| GET | `/notifications` | `?limit=&cursor=` | `{items: notification_dict[], next_cursor}` |
| POST | `/notifications/read-all` | — | `{ok: true}` |
| POST | `/notify/apartment/{apt_id}` | `{text}` | `{chat_id, message_id}` |
| GET | `/parcels` | `?status=&limit=&cursor=` | `{items: parcel_dict[], next_cursor}` |
| POST | `/parcels` | `{apartment_id, description}` (concierge) | `parcel_dict` |
| POST | `/parcels/{id}/handed` | — | `parcel_dict` |
| POST | `/shifts/start` | — (concierge) | `{id, started_at}` |
| POST | `/shifts/end` | — (concierge) | `{id, ended_at}` |
| GET | `/shift-notes` | `?limit=&cursor=` | `{items: [{id, user_id, text, ...}], next_cursor}` |
| POST | `/shift-notes` | `{text}` | `{id, text, created_at}` |
| POST | `/files` | `multipart/form-data`: `file` | `file_dict` |
| GET | `/files/{file_id}` | — | бинарный файл |
| GET | `/audit` | `?user_id=&action=&limit=&cursor=` | `{items: [{id, user_id, action, ...}], next_cursor}` |
| GET | `/analytics/summary` | `?days=30` | `{period_days, requests: {total, by_status, ...}, ...}` |
| GET | `/health` | — (без токена) | `{server, db, mqtt, gateway, ...}` |
| POST | `/demo/seed` | — | `{ok: true, ...}` |
| POST | `/demo/reset` | — (admin) | `{ok: true, mqtt_published}` |
| POST | `/demo/simulate` | `{device_id, state: {}}` | `{ok: true, mqtt_published}` |
| POST | `/demo/burst` | `{open}` | **202** `{command_id, status}` |

---

## 11. WebSocket `/api/v1/ws?token=<access_token>`

Подключение: сервер сразу шлёт `{"type": "connected", "channels": ["user"]}`.

Клиент → сервер:
```json
{"type": "subscribe", "channels": ["apartment:1", "district", "chats"]}
{"type": "typing", "chat_id": 12}
{"type": "ping"}
```
Ответы: `{"type":"subscribed","channels":[...],"denied":[...]}`, `{"type":"pong"}`, `{"type":"error","error":{...}}`.

Сервер → клиент (широковещание):
```json
{ "type": "<event>", "data": { ... }, "ts": "2026-11-24T10:00:00+00:00" }
```
IPv4-каналы: `user`, `district`, `chats`, `alarms` (concierge/support/admin), `access` (concierge/admin), `support` (support/admin), `requests` (resident/staff/support/admin), `incidents` (admin/support/staff), `apartment:<id>` — только для своих квартир.

Пример подписки из README: `{"type":"subscribe","channels":["apartment:1","district","chats"]}`.

---

## 12. Что важно при интеграции фронтенда

1. **Нет публичной регистрации** — `POST /users` требует роль `admin`.
2. `GET /apartments/{id}/state` — один запрос на весь экран квартиры: устройства + охрана + активные тревоги.
3. Команды асинхронные: после 202 нужно слушать WS `command.result` и обновлять состояние по `GET /commands/{command_id}`.
4. Списки всегда `{items, next_cursor}`, а не голый массив; `next_cursor: null` = конец.
5. Ошибки не в `detail`, а в `error.code` / `error.message` — фронтенд должен парсить именно их.
6. Даты ISO 8601 UTC, числа с плавающей точкой округлены до 2 знаков (`balance`, `amount`).
7. Бэкенд поднимает CORS `allow_origins=["*"]`, можно стучаться с любого origin.
