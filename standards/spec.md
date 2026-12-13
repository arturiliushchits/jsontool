# Технічна специфікація (Spec) — JSON Tool
> [!WARNING]
> Можна було б покращити архітектуру прибравши патерни (наприклад Strategy→передача функції в аргументах іншої функції), які у свої часи розроблялись для обмежень об'єктно-орієнтованих мов як java, C# й ін. Але використаня ООП патернів є вимогою замовника.

## 1. Загальний опис проєкту

**JSON Tool** — це легкий вебінструмент для роботи з JSON Schema та валідації JSON-даних. Проєкт розробляється без системи авторизації користувачів. Доступ до збережених проектів здійснюється за допомогою унікальних публічних посилань (slug/link).

Основний фокус розробки: **мінімалізм, відсутність надлишкового коду та суворе дотримання паттернів проектування**.


## 2. Архітектура та компоненти системи

Система складається з двох основних частин: **Клієнт (Public Frontend)** та **Бекенд (Node.js Server)**.

```mermaid
flowchart TB
    %% ================= CLIENT =================
    subgraph CLIENT["КЛІЄНТ — Browser"]
        direction TB

        EDITOR["Code Editor<br/>JSON + Syntax Highlighting"]
        PROPS["Visual Properties &<br/>Metadata Editor<br/><small>Flyweight Method</small>"]

        SUBJECT["EditorSubject<br/><small>Observer Pattern</small>"]

        VALIDATION["LiveValidationHandler<br/><small>Template Method</small>"]
        SAVE["Manual Save<br/><small>Remote Snapshot</small>"]

        EDITOR -->|"події редагування"| SUBJECT
        PROPS -->|"події редагування"| SUBJECT

        SUBJECT --> VALIDATION
    end

    %% ================= API =================
    VALIDATION -->|"HTTP API"| ROUTES
      SAVE -->|"HTTP API"| ROUTES

    %% ================= BACKEND =================
    subgraph BACKEND["БЕКЕНД — Node.js"]
        direction TB

        ROUTES["Schema Routes<br/><small>/api/schemas</small>"]
        CORE["Validation Core<br/><small>Template Method</small>"]
        EXPORT["Export Core<br/><small>Strategy</small>"]

        ROUTES --> DB
        CORE --> DB
        EXPORT --> DB
    end

    %% ================= DATABASE =================
    DB[("SQLite Database<br/><small>db/schema</small>")]

    %% ================= STYLES =================
    classDef client fill:#e8f1ff,stroke:#2563eb,stroke-width:2px,color:#111827
    classDef backend fill:#ecfdf5,stroke:#059669,stroke-width:2px,color:#111827
    classDef pattern fill:#fff7ed,stroke:#ea580c,stroke-width:2px,color:#111827
    classDef database fill:#f3e8ff,stroke:#9333ea,stroke-width:2px,color:#111827

    class EDITOR,PROPS client
    class SUBJECT,VALIDATION pattern
    class SAVE client
    class ROUTES,CORE,EXPORT backend
    class DB database

```


## 3. Деталізація Паттернів Проектування

### 3.1. Strategy (Стратегія)
- **Розташування**: `/server/core/export/`
- **Призначення**: Формування експорту JSON-схеми в різні формати.
- **Класи/Інтерфейси**:
  - `ExportStrategy` (інтерфейс з методом `export(schemaObject)`).
  - `MarkdownExportStrategy` — перетворює схему у форматовану Markdown-таблицю.
  - `JsonExportStrategy` — форматує канонічний JSON рядок.
  - `ExportContext` — приймає обрану стратегію та викликає експорт.

### 3.2. Command (Команда)
- **Розташування**: `/public/js/commands.js` та `/server/core/history/`
- **Призначення**: Управління історією дій над схемою (Undo/Redo на клієнті, збереження станів у БД).
- **Класи**:
  - `Command` (інтерфейс: `execute()`, `undo()`).
  - `UpdatePropertyCommand` — зміна конкретної властивості схеми через візуальний редактор.
  - `ReplaceSchemaCommand` — повна заміна тексту схеми.
  - `CommandHistory` — стек виконаних команд для Undo/Redo.

### 3.3. Template Method (Шаблонний метод)
- **Розташування**: `/server/core/validation/BaseValidator.js`
- **Призначення**: Єдиний каркас алгоритму валідації з визначеними кроками.
- **Алгоритм**:
  1. `parseJson(rawText)` — базовий `JSON.parse` та відловлювання синтаксичних помилок.
  2. `validateRules(parsedData, schema)` — абстрактний крок, який реалізують підкласи.
  3. `formatErrors(rawErrors)` — уніфікація структури помилок для UI.
- **Реалізації**:
  - `SchemaStructureValidator` — перевіряє правила самій JSON Schema ( draft-07 / draft-2020-12 ).
  - `JsonValueValidator` — перевіряє відповідність JSON-значення заданій схемі.

### 3.4. Flyweight (Легковаговик)
- **Розташування**: `/public/js/ui/`
- **Призначення**: Спрощення розробки шляхом перевикористовування UI-компонентів (за схожим принципом до React-classes).
- **Класи**:
  - `TypeControlFlyweight` — Flyweight об'єкт: зберігає розділюваний стан для типу даних.
  - `TypeControlFactory ` — Flyweight Factory: кешує і перевикористовує єдині екземпляри controls.

### 3.5. Observer (Спостерігач)
- **Розташування**: `/public/js/observer.js`
- **Призначення**: Реактивне оновлення UI та автоматична валідація при редагуванні. Віддалене збереження запускається лише явною дією користувача.
- **Класи**:
  - `EditorSubject` — реєструє слухачів та викликає `notify(schemaText)`.
  - `LiveValidationObserver` — запускає валідацію при зміні тексту.
  - `FlatViewObserver` — перераховує та оновлює плоске представлення JSON.

---

## 4. Схема бази даних (SQLite)

### 4.1. Схема ER

```mermaid
erDiagram
    schemas ||..o{ schema_history : "має історію змін"

    schemas {
        INTEGER id PK "AUTOINCREMENT"
        TEXT link "Унікальний хеш посилання"
    }

    schema_history {
        INTEGER id PK "AUTOINCREMENT"
        INTEGER schema_id FK "Посилання на schemas.id"
        TEXT content "Повний вміст JSON Schema"
      TEXT label "Назва snapshot (nullable)"
        DATETIME created_at "DEFAULT CURRENT_TIMESTAMP"
    }
```

### 4.2. Специфікація таблиць

#### Таблиця `schemas`
| Поле | Тип | Обмеження | Опис |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Унікальний ідентифікатор теми |
| `link` | `TEXT` | `UNIQUE NOT NULL` | Унікальний хеш/slug для поширення посилання |

#### Таблиця `schema_history`
| Поле | Тип | Обмеження | Опис |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Унікальний ідентифікатор запису історії |
| `schema_id` | `INTEGER` | `FOREIGN KEY (schemas.id) ON DELETE CASCADE` | Посилання на батьківську схему |
| `content` | `TEXT` | `NOT NULL` | Текстовий вміст JSON Schema |
| `label` | `TEXT` | `NULL` | Необов'язкова назва збереженої версії |
| `created_at` | `DATETIME` | `DEFAULT CURRENT_TIMESTAMP` | Дата та час створення версії |

---

## 5. API Endpoints

### 5.1. Схеми та Історія
- **`POST /api/schemas`**
  - **Опис**: Створює нову схему або зберігає нову версію існуючої.
  - **Body**: `{ "link": "optional-link-hash", "content": "{\"...\"}", "label": "optional-name" }`
  - **Response**: `{ "link": "abc123xyz", "historyId": 12, "updatedAt": "...", "label": "2026-10-21 16:47:46 UTC" }`
  - Якщо `label` відсутній або порожній, сервер встановлює UTC дату й час у форматі `YYYY-MM-DD HH:mm:ss UTC`.
  - Викликається кнопкою **Save version** або **Share**; Share спершу зберігає версію, потім копіює посилання.

- **`GET /api/schemas/:link`**
  - **Опис**: Отримує останній стан схеми за її посиланням.
  - **Response**: `{ "link": "abc123xyz", "content": "{\"...\"}" }`

- **`GET /api/schemas/:link/history`**
  - **Опис**: Отримує список усіх історичних версій схеми.
  - **Response**: `[ { "id": 1, "created_at": "...", "content": "{...}", "label": "2026-10-21T10:31:07.000Z" }, ... ]` у порядку від найстарішої версії до найновішої.

- **`GET /api/schemas/:link/history/:historyId`**
  - **Опис**: Відновлює конкретну версію з історії.
  - **Response**: `{ "id": 12, "content": "{\"...\"}" }`

- **`PATCH /api/schemas/:link/history/:historyId`**
  - **Опис**: Перейменовує snapshot.
  - **Body**: `{ "label": "Initial draft" }` (1–80 символів після обрізання пробілів).
  - **Response**: `{ "id": 12, "label": "Initial draft" }`

- **`DELETE /api/schemas/:link/history/:historyId`**
  - **Опис**: Видаляє snapshot. Якщо це останній snapshot, також видаляє схему та її публічне посилання.
  - **Response**: `{ "id": 12, "deleted": true, "schemaDeleted": false }`
  - Клієнт запитує підтвердження користувача перед відправленням запиту.

### 5.2. Експорт
- **`POST /api/export`**
  - **Опис**: Експортує надану схему в обраний формат за допомогою Strategy.
  - **Body**: `{ "content": "{\"...\"}", "format": "markdown" | "json" }`
  - **Response**: `{ "result": "| Field | Type | ... |" }`

### 5.3. Валідація
- **`POST /api/validate/schema`**
  - **Body**: `{ "content": "{\"type\":\"object\"}" }`
  - **Response**: `{ "valid": true, "errors": [] }`
- **`POST /api/validate`**
  - **Body**: `{ "schema": "{...}", "data": "{...}" }`
  - **Response**: `{ "valid": false, "errors": [{ "path": "/name", "keyword": "required", "message": "..." }] }`

The server requires Node.js 22.13 or newer for the built-in `node:sqlite` module. The browser keeps edits and local Undo/Redo state separate from remote snapshots. Save explicitly creates a remote snapshot; Share saves the current snapshot before copying its link.


## 6. Ключові сценарії використання (Data Flow)

### Сценарій 1: Редагування метаданих властивості через візуальний UI
1. Користувач змінює `description` поля у візуальному акордеон-списку.
2. Створюється об'єкт `UpdatePropertyCommand` і виконується.
3. Оновлюється текстовий редактор.
4. `EditorSubject` (Observer) викликає підписників.
5. `LiveValidationObserver` перевіряє схему автоматично; локальна історія підтримує Undo/Redo без мережевих запитів.
6. Користувач натискає **Save version**, щоб явно додати snapshot у `schema_history`.

Remote snapshots можна перейменувати, відновити або видалити. Видалення потребує підтвердження; видалення останнього snapshot також видаляє публічне посилання. Відновлення змінює лише локальний стан редактора, доки користувач знову не натисне **Save version**. Нова локальна правка після Undo відгалужує історію та замінює майбутні локальні стани.

## 7. Перевірка якості

- `npm test` запускає модульні (`node:test`), інтеграційні (HTTP API через нативний `fetch`) та end-to-end тести (Playwright, Chromium).
- `npm run test:unit`, `npm run test:integration` і `npm run test:e2e` запускають окремі набори.
- `npm run test:mutation` запускає StrykerJS з `tap-runner` для модульних тестів. Звіти зберігаються в `reports/mutation/`; пережиті мутації класифікуються в `tests/mutation-survivors.md`.
- Перед першим запуском браузерних тестів виконайте `npx playwright install chromium`.

### Сценарій 2: Валідація JSON-даних за схемою
1. Користувач вводить JSON-значення в панель перевірки.
2. Клієнт/Сервер викликає `JsonValueValidator`, розширений від `BaseValidator` (Template Method).
3. Для кожного поля схеми запитується валідатор з `ValidatorFactory` (Flyweight).
4. Збирається уніфікований список помилок та повертається на UI.

## 8. Специфікація CI/CD та розгортання — JSON Tool

### 1. Вимоги до CI
CI запускається автоматично на кожен Pull Request і пуш у гілку розробки/інтеграції та **блокує мердж**, якщо хоча б одна перевірка завершилася помилкою.

Обов'язкові перевірки в CI:
1. **Conventional Commits**: перевірка формату повідомлень комітів / назви PR (наприклад, `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `ci:`).
2. **Стиль і лінт**: перевірка форматування та лінтингу коду (Biome).
3. **Білд / перевірка збірки**: перевірка коректності збірки/синтаксису застосунку.
4. **Тести**: запуск модульних та інтеграційних тестів на ізольованих тимчасових базах/портах усередині раннера CI (без підключення до БД стейджу чи проду).

#### Політика мерджу
* Злиття в основну гілку дозволено лише за умови успішного (зеленого) проходження всіх обов'язкових job-ів CI.
* Ручний обхід перевірок без виправлення помилок заборонено.
* Наявність локальних Git-хуків не скасовує обов'язковості перевірок у CI.

### 3. Вимоги до CD (Continuous Delivery на staging)
* **Тригер**: успішний коміт / мердж у цільову гілку (`main`) автоматично запускає деплой на стейджинг-середовище.
* **Доступність**: задеплоєний стейдж-сервіс доступний з інтернету по HTTPS.
* **Ендпойнт `/version`**: на стейджі реалізовано маршрут `GET /version`, який повертає SHA задеплоєного коміту (використовується для верифікації релізу та в наступних завданнях).

### 4. Межі доступу CI та міграції без простою
* **Ізоляція CI**: раннер GitHub Actions не має доступів (кредитів, мережевого доступу, секретів) до баз даних staging та prod, а також не виконує SSH-підключень до прод-машини для перезапуску.
* **Міграції при старті**: міграції схеми виконуються під час старту контейнера/сервісу однаковим механізмом на staging і prod.
* **Розділення кроків**:
  * міграції структури (DDL) і оновлення даних / seed виконуються окремими кроками;
  * створення індексів виділено в окремий крок, щоб уникати тривалих блокувань і циклів «таймаут → падіння → рестарт»;
  * скрипти є ідемпотентними.
* **Blue-green / готовність (readiness)**: нова версія сервісу не отримує трафік до завершення ініціалізації та готовності; до цього моменту трафік обслуговує попередня активна версія (з урахуванням особливостей безплатного тарифу хостингу, зафіксованих у DEFENSE та ADR).

### 5. Аудит та критерії готовності
* Проведено демонстрацію/аудит падіння CI на навмисному порушенні (лінт/тест/стиль/conventional commit) та блокування мерджу до виправлення.
* Зафіксовано успішний прогін CI, автодеплой на стейдж після мерджу та коректну відповідь `GET /version`.

## 9. Сценарії навантаження та базові орієнтири

### 9.1. Типові сценарії роботи
1. **Читання та перегляд історії**: вибірка поточної схеми та знімків історії з SQLite.
2. **Валідація та експорт**: перевірка JSON Schema / JSON-даних та формування Markdown/JSON-експорту.
3. **Збереження версій і робота з великим JSON у редакторі (до ~2 МБ)**: запис нових версій у `schema_history` та клієнтська підсвітка/обробка великих JSON у межах обмеження розміру.

### 9.2. Базові метрики та перевірки
- Навантажувальний тест і профайлер: базова лінія, **p50 / p95 / p99**, розкид/повтори, **CPU vs очікування**, **RAM**.
- Фронтенд: **Lighthouse / PageSpeed / web-vitals** (LCP, CLS, INP) та поведінка редактора на великих документах у межах ліміту ~2 МБ.
- БД (SQLite): план запиту, індекси та фактична кількість рядків у таблицях `schemas` і `schema_history`.