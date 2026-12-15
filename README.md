## Endterm. Task Tracker — team projects, kanban boards and task search

> [!TIP]
> To see all works in this repository, please check the [master branch](../../tree/master).

> [!NOTE]
> The endterm is built on top of HW3/HW4 (FastAPI + PostgreSQL + Alembic + JWT + React), so in the git log it looks like a continuation.

**Purpose.** A small team task tracker: people create **projects**, split them into **tasks** on a kanban board
(*to do → in progress → done*), set priorities and due dates, **invite** teammates to their projects, **assign** tasks
and label them with shared **tags**. Everything is **private**: a project is visible only to its owner and to users who
**accepted an invitation** (the owner invites a registered user by username, the user accepts or declines it on the
*Invitations* page). Guests only see the landing page and can sign up / log in. Every user gets a personal
**dashboard** with their projects, pending invitations, tasks assigned to them and overdue/due-soon counters, and a
global **task search** with filters.

### Requirements checklist

| Requirement | Where |
|---|---|
| Client-side frontend, REST API, relational DB | React SPA ([frontend/](frontend)) · FastAPI ([src/](src)) · PostgreSQL + Alembic migrations ([alembic/](alembic)) |
| ≥ 3 models with relationships + ORM | 6 models + 1 association table, SQLAlchemy 2 ORM ([src/db.py](src/db.py)): 1:1, 1:N and M:N — see [Data model](#data-model) |
| ≥ 12 meaningful endpoints (CRUD + related data) | **51** endpoints — [docs/API.md](docs/API.md#endpoints) |
| Validation, HTTP status codes, error handling | Pydantic schemas ([src/schemas.py](src/schemas.py)); 400/401/403/404/409/422/500 — [errors](docs/API.md#errors) |
| Signup, login, logout, protected routes/endpoints, permissions | JWT access + refresh, `POST /auth/logout` revokes tokens; owner/member/creator rules ([src/permissions.py](src/permissions.py)); `<ProtectedRoute>` in the SPA |
| Guest vs. authenticated content | Guests: landing page + sign up / log in only (every data endpoint → `401`). Users: projects, invitations, members, boards, dashboard, tags, profile — [table](docs/API.md#permissions-and-visibility) |
| Filtering, search, sorting, pagination via query params | `q`, filters, `sort=-field`, `limit`/`offset` + `X-Total-Count` on every list ([src/listing.py](src/listing.py)) |
| Frontend view / create / edit / delete | Projects, tasks, tags, invitations, members, profile, account |
| API services separated from UI components | [frontend/src/services/](frontend/src/services) — pages never call `fetch` |
| Routes & query params survive reload | All filters/sort/page live in the URL (`useUrlState`), session restored from stored tokens, nginx SPA fallback |
| API docs + complete Postman collection | [docs/API.md](docs/API.md), Swagger `/docs`, [postman/](postman/TaskTracker.postman_collection.json) (77 requests, all 51 endpoints) |
| Docker | `docker compose up --build` – db, backend, frontend |
| No secrets / no demo credentials | `.env` is git-ignored (template: [.env.example](.env.example)); seeded accounts are locked |

### Stack

| Service    | Tech                                                                                     | Port   |
|------------|------------------------------------------------------------------------------------------|--------|
| `db`       | PostgreSQL 13                                                                            | `5432` |
| `backend`  | Python 3.12, FastAPI, SQLAlchemy 2 (async, psycopg 3), Alembic, Pydantic v2, PyJWT, bcrypt | `8000` |
| `frontend` | React 18 + React Router 6 (Vite build), served by nginx which proxies `/api/*` → backend   | `3000` |

### Quick start (Docker Compose)

```bash
cp .env.example .env            # then set POSTGRES_PASSWORD and a long random JWT_SECRET_KEY
docker compose up --build
```

| What                      | URL                                                   |
|---------------------------|-------------------------------------------------------|
| Frontend                  | http://localhost:3000                                 |
| Backend API / Swagger UI  | http://localhost:8000 / http://localhost:8000/docs    |
| Backend through frontend  | http://localhost:3000/api/... (nginx proxy, no CORS)  |

On start the backend runs `alembic upgrade head` (schema + built-in tags). Open the app, **sign up**, and you are
logged in. To reset the database: `docker compose down -v && docker compose up --build`.

Generate a secret: `python -c "import secrets; print(secrets.token_urlsafe(48))"`.

### Local development (without Docker for backend / frontend)

```bash
docker compose up -d db
uv sync
POSTGRES_HOST=localhost uv run alembic upgrade head
POSTGRES_HOST=localhost uv run python src/main.py         # http://localhost:8000

cd frontend && npm install && npm run dev                 # http://localhost:5173 (proxies /api → :8000)
```

Lint/format the backend: `uv run ruff check src alembic && uv run ruff format src alembic`.

### Postman

[postman/TaskTracker.postman_collection.json](postman/TaskTracker.postman_collection.json) – **77 requests / 90 tests**, every one of the 51 endpoints at least once. Folders follow a real scenario:
auth → me & profile → users → tags → projects → invitations & members → tasks → leave project → password & logout →
cleanup. Each request has a short description; there is one example for every error code (400, 401, 403, 404, 409, 422).
Run the whole collection with the Collection Runner (or `npx newman run postman/TaskTracker.postman_collection.json`);
`runId` is generated automatically, so it can be re-run many times.

- Collection-level auth is Bearer `{{accessToken}}`; **Login** stores tokens in collection variables automatically.
- Requests are chained – run the whole collection top to bottom (Collection Runner) or:

```bash
npx newman run postman/TaskTracker.postman_collection.json
```

Every run creates its own users/tags/projects (random suffix) and deletes them in the *Cleanup* folder.

### API documentation

Full reference: **[docs/API.md](docs/API.md)** (auth flow, permissions, query parameters, errors, validation rules,
all endpoints with request/response examples). Interactive: http://localhost:8000/docs and `/redoc`.

---

## Data model

```mermaid
erDiagram
    USERS ||--o| PROFILES : "has (1:1)"
    USERS ||--o{ PROJECTS : "owns (1:N)"
    PROJECTS ||--o{ TASKS : "contains (1:N)"
    USERS |o--o{ TASKS : "assigned to (1:N)"
    TASKS }o--o{ TAGS : "tagged (M:N via task_tags)"
    USERS |o--o{ TAGS : "created (1:N)"
    PROJECTS ||--o{ PROJECT_MEMBERS : "members / invitations (1:N)"
    USERS ||--o{ PROJECT_MEMBERS : "is invited / member (1:N)"

    USERS {
        int id PK
        string username UK
        string email UK
        string name
        string hashed_password "bcrypt"
        int token_version "bumped on password change"
        datetime created_at
    }
    PROFILES {
        int user_id PK,FK
        text bio
        string job_title
        string location
        string website
        datetime updated_at
    }
    PROJECTS {
        int id PK
        string name
        text description
        int owner_id FK
        datetime created_at
    }
    TASKS {
        int id PK
        string title
        text description
        string status "todo | in_progress | done"
        int priority "1..5"
        date due_date
        int project_id FK
        int assignee_id FK "nullable"
        datetime created_at
        datetime updated_at
    }
    TAGS {
        int id PK
        string name UK
        string color "#rrggbb"
        int created_by_id FK "nullable, NULL = built-in"
        datetime created_at
    }
    PROJECT_MEMBERS {
        int id PK
        int project_id FK
        int user_id FK
        int invited_by_id FK "nullable"
        string status "pending | accepted"
        datetime created_at
        datetime responded_at
    }
    TASK_TAGS {
        int task_id PK,FK
        int tag_id PK,FK
    }
```

| Relationship               | Type         | On delete                                     |
|----------------------------|--------------|-----------------------------------------------|
| User ↔ Profile             | one-to-one   | deleting a user deletes the profile           |
| User → Projects (owner)    | one-to-many  | deleting a user deletes their projects        |
| Project → Tasks            | one-to-many  | deleting a project deletes its tasks          |
| User → Tasks (assignee)    | one-to-many  | deleting a user un-assigns their tasks        |
| Task ↔ Tags                | many-to-many | deleting a task/tag removes only the links    |
| User → Tags (creator)      | one-to-many  | deleting a user turns their tags into built-in ones |
| Project ↔ Users (members)  | many-to-many via `project_members` (invitation = `pending`, member = `accepted`) | deleting a project or user deletes the rows |

**Seed data** ([7c1e5d8f2a90](alembic/versions/7c1e5d8f2a90_seed_demo_data.py), [b9e2c7d4f1a6](alembic/versions/b9e2c7d4f1a6_seed_profiles_and_tags.py)):
12 users, 12 profiles, 15 projects, 150 tasks, 12 built-in tags, ~300 task↔tag links. Since
[e7b3d9a2c4f1](alembic/versions/e7b3d9a2c4f1_project_members_invitations.py) nothing is public, so this sample content is
not visible to anybody; new users only see their own projects and projects they were invited to. The built-in tags are
available to everyone. The seeded users are **locked** (no usable password, [c5a8e3f1b7d2](alembic/versions/c5a8e3f1b7d2_endterm_visibility_tag_owner.py)) — they only
author the sample content; there are no demo credentials, every real user signs up.

## Frontend

| Route                 | Access          | What it does |
|-----------------------|-----------------|--------------|
| `/`                   | guests          | Landing page (logged-in users are redirected to `/dashboard`) |
| `/login`, `/signup`   | guests only     | Forms with API validation errors; after login you return to the page (incl. query) you came from |
| `/dashboard`          | 🔒 protected     | Stats, pending invitations (accept/decline), own projects CRUD (search + pagination), tasks assigned to me with inline status change |
| `/projects`           | 🔒 protected     | All my projects (owned + joined): search, role filter, sort, pagination, create project |
| `/projects/:id`       | 🔒 protected     | Kanban board + **members panel**: invite by username (with suggestions), pending invitations, remove member / leave. Members create, edit, move, assign tasks; owner also deletes. Board filters in the URL |
| `/tasks`              | 🔒 protected     | **Task search** across my projects: text, status, min priority, tag, assignee (incl. "assigned to me"), overdue, sort, pagination |
| `/invitations`        | 🔒 protected     | Invitations to other people's projects: accept (opens the board) or decline; count badge in the navbar |
| `/tags`               | 🔒 protected     | Create tags; edit/delete own tags; search, "only mine" |
| `/profile`            | 🔒 protected     | Account info, edit username/name/email, change password, profile (1:1) CRUD, delete account |

Structure ([frontend/src/](frontend/src)):

```
services/        API layer — the only code that talks to the backend
  http.js        fetch wrapper: JWT header, refresh-once on 401, error formatting, X-Total-Count
  auth.js me.js projects.js tasks.js tags.js users.js   one service per resource
hooks.js         useApi (loading/error), useAction (mutations), useUrlState (filters ⇄ URL query string)
AuthContext.jsx  current user, login/signup/logout, session restore after reload
components/      layout, route guards, pagination, search input, badges
pages/           Home (landing), Dashboard, Projects, ProjectBoard, Invitations, Tasks, Tags, Profile, Login, Signup
```

- Tokens are stored in `localStorage`; on `401` the client calls `/auth/refresh` once (single-flight) and retries; if that
  fails the user is logged out with a *"session expired"* message. **Log out** calls `POST /auth/logout` (server-side
  revocation) and clears the tokens.
- Filters, sorting and the current page are stored in the URL query string, so reloads, back/forward and shared links
  show exactly the same view. Deep links work in Docker thanks to nginx `try_files … /index.html`.
- Every request has a loading state and inline error messages (with *Retry* where useful).

## Backend structure

```
src/
  main.py          app, CORS (exposes X-Total-Count), routers, global 500 handler
  settings.py      configuration from environment / .env
  db.py            SQLAlchemy models, session dependency, 404/409 helpers
  schemas.py       Pydantic request/response models, query-parameter models (validation)
  security.py      bcrypt hashing, JWT create/decode
  dependencies.py  CurrentUser (required auth on every data endpoint)
  permissions.py   visibility rules: owner + accepted members only; assignee must be a member
  listing.py       shared search / filter / sort / pagination helpers
  routers/         auth, me, users, projects, members (members & invitations), tasks, tags
alembic/versions/  schema migrations + sample data
```
