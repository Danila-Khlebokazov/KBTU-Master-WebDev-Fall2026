# Task Tracker — API documentation

Base URL: `http://localhost:8000` (directly) or `http://localhost:3000/api` (through the frontend's nginx proxy).
All bodies are JSON. Interactive OpenAPI docs: **`/docs`** (Swagger UI, click *Authorize* and paste an access token)
and **`/redoc`**; raw schema at `/openapi.json`.

Legend: 🔓 public (guest allowed) · 👤 optional auth (result depends on who asks) · 🔒 requires
`Authorization: Bearer <access_token>`.

## Contents

1. [Authentication](#authentication)
2. [Permissions and visibility](#permissions-and-visibility)
3. [List endpoints: filtering, search, sorting, pagination](#list-endpoints-filtering-search-sorting-pagination)
4. [Errors](#errors)
5. [Validation rules](#validation-rules)
6. [Endpoints](#endpoints) — [auth](#auth) · [me](#current-user-me) · [users](#users) · [projects](#projects) · [tasks](#tasks) · [tags](#tags)
7. [Data objects](#data-objects)

---

## Authentication

| Step            | Endpoint             | Notes                                                                                      |
|-----------------|----------------------|--------------------------------------------------------------------------------------------|
| Sign up         | `POST /auth/signup`  | Creates an account; password is hashed with **bcrypt**.                                    |
| Log in          | `POST /auth/login`   | Returns an **access token** (15 min) and a **refresh token** (7 days), both HS256 JWTs.    |
| Use             | any 🔒 endpoint      | Header `Authorization: Bearer <access_token>`.                                             |
| Refresh         | `POST /auth/refresh` | Exchanges a refresh token for a new pair (access tokens are rejected here and vice versa). |
| Log out         | `POST /auth/logout`  | Revokes **all** access and refresh tokens of the user (every device).                      |
| Change password | `PUT /me/password`   | Also revokes all old tokens; the response contains a fresh pair for this session.          |

JWT claims: `sub` (user id), `type` (`access` / `refresh`), `ver` (user's `token_version`), `iat`, `exp`.
Logout and password change increment `token_version`, so every token issued before becomes invalid (`401`).

A missing, malformed, expired or revoked token → `401` with header `WWW-Authenticate: Bearer`.
On 👤 endpoints a *missing* token means "guest", but an *invalid* token is still `401` (so clients can refresh).

The JWT secret, database credentials etc. come from environment variables (`.env`, never committed — see `.env.example`).
There are no demo accounts: seeded content belongs to locked accounts that nobody can log in to, and every user
registers through `/auth/signup`.

## Permissions and visibility

| Resource       | Read                                                                                          | Create         | Update / delete                                            |
|----------------|-----------------------------------------------------------------------------------------------|----------------|------------------------------------------------------------|
| Project        | public projects: everyone; **private** projects: owner + users assigned to one of its tasks    | any user 🔒    | owner only (`403` otherwise)                               |
| Task           | same as its project                                                                           | project owner  | edit: project owner or the assignee; delete: project owner |
| Tag            | everyone                                                                                      | any user 🔒    | only the creator; seeded (built-in) tags are read-only     |
| User / profile | everyone (email is only visible to the user themselves via `/me`)                             | `/auth/signup` | only yourself via `/me`                                    |

Hidden (private) projects and their tasks answer **`404`** rather than `403`, so their existence is not leaked.

**Guest vs. authenticated user**

| Guest                                                        | Logged-in user                                                                          |
|--------------------------------------------------------------|-----------------------------------------------------------------------------------------|
| Browse/search public projects, boards and tasks (read-only)  | Everything a guest can, plus private projects they own or are assigned in               |
| —                                                            | Dashboard (`/me/stats`), own projects (CRUD, public/private), tasks (CRUD, assign, move) |
| —                                                            | Create tags, edit/delete own tags, filter "my tags" and "assigned to me"                |
| —                                                            | Account: profile (1:1) CRUD, change username/email/password, logout, delete account     |

## List endpoints: filtering, search, sorting, pagination

Every list endpoint accepts query parameters and returns a JSON **array** for the requested page. The **total number of
matches** (ignoring `limit`/`offset`) is returned in the **`X-Total-Count`** response header.

| Parameter | Meaning                                              | Example                          |
|-----------|------------------------------------------------------|----------------------------------|
| `limit`   | page size, `1..100` (default `20`; `100` for tags)   | `limit=10`                       |
| `offset`  | items to skip, `>= 0` (default `0`)                  | `offset=20` → page 3 of size 10  |
| `sort`    | field name, ascending; prefix `-` for descending     | `sort=-due_date`                 |
| `q`       | case-insensitive substring search (max 100 chars)    | `q=login`                        |

Ties are always broken by `id`, so pages are stable. Unknown `sort` values or invalid filters → `422`.

| Endpoint(s)                                                                                  | Filters                                                                                                                                     | `sort` fields                                                         |
|----------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------|
| `GET /projects`, `/me/projects`, `/users/{id}/projects`                                      | `q` (name, description), `owner_id`, `is_public`                                                                                            | `id`, `name`, `created_at`                                            |
| `GET /tasks`, `/projects/{id}/tasks`, `/me/tasks`, `/users/{id}/tasks`, `/tags/{id}/tasks`   | `q` (title, description), `status`, `priority`, `min_priority`, `project_id`, `assignee_id`, `unassigned`, `tag_id`, `due_from`, `due_to`, `overdue` | `id`, `title`, `status`, `priority`, `due_date`, `created_at`, `updated_at` |
| `GET /users`                                                                                 | `q` (username, name)                                                                                                                        | `id`, `username`, `name`, `created_at`                                |
| `GET /tags`                                                                                  | `q` (name), `mine=true` (🔒 own tags only)                                                                                                   | `id`, `name`, `created_at` (default `name`)                           |

Task filter details: `min_priority=4` → priority 4 or 5; `unassigned=true` → no assignee (cannot be combined with
`assignee_id`); `due_from` / `due_to` → inclusive `YYYY-MM-DD` range (`due_from <= due_to`); `overdue=true` → due date
in the past and status not `done`.

```http
GET /tasks?status=todo&min_priority=4&tag_id=3&q=api&sort=-priority&limit=10&offset=0

200 OK
X-Total-Count: 7
[ { "id": 129, "title": "Deploy REST endpoints", ... }, ... ]
```

## Errors

All errors are JSON with a `detail` field.

| Status | When                                                                                     | Example body                                                                     |
|--------|------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------|
| `400`  | Wrong current password on password change                                                | `{"detail": "Current password is incorrect"}`                                    |
| `401`  | Missing / invalid / expired / revoked token; wrong login credentials                     | `{"detail": "Not authenticated"}`                                                |
| `403`  | Authenticated, but not allowed (not the owner / creator, built-in tag)                   | `{"detail": "Only the project owner can do this"}`                               |
| `404`  | Resource does not exist **or is private and not visible to you**                         | `{"detail": "Project 42 not found"}`                                             |
| `409`  | Username / email / tag name already taken; profile already exists                        | `{"detail": "User with this username already exists"}`                           |
| `422`  | Body / path / query validation failed, unknown body fields, referenced id does not exist | `{"detail": [{"loc": ["query", "sort"], "msg": "Input should be 'id', ..."}]}`   |
| `500`  | Unexpected server error (internals are never leaked)                                     | `{"detail": "Internal Server Error"}`                                            |

## Validation rules

- `username`: 3..50 chars `[a-z0-9._-]`, stored lowercase, unique. `email`: valid format, stored lowercase, unique.
- `password`: 8..72 characters (bcrypt limit); a new password must differ from the current one.
- `name` / `title`: 1..255 chars; `description` / `bio`: ≤ 5000; `job_title` / `location`: ≤ 100; `website`: `http(s)://…`.
- Task `status`: `todo | in_progress | done`; `priority`: 1..5; `due_date`: `YYYY-MM-DD`; `tag_ids`: ≤ 20 existing ids.
- Tag `name`: 1..50 chars, unique; `color`: `#rrggbb`.
- Unknown body fields are rejected; PATCH bodies need at least one field; required fields cannot be set to `null`.
- **PUT** replaces all editable fields (omitted optional fields reset to defaults); **PATCH** changes only the fields sent.

## Endpoints

43 endpoints (42 + health check).

| #  | Method | URL                    | Auth | Description                                                                   | Success |
|----|--------|------------------------|------|-------------------------------------------------------------------------------|---------|
| 0  | GET    | `/health`              | 🔓   | Health check                                                                  | 200     |
| 1  | POST   | `/auth/signup`         | 🔓   | Register                                                                      | 201     |
| 2  | POST   | `/auth/login`          | 🔓   | Get access + refresh tokens                                                   | 200     |
| 3  | POST   | `/auth/refresh`        | 🔓   | New token pair from a refresh token                                           | 200     |
| 4  | POST   | `/auth/logout`         | 🔒   | Revoke all tokens of the current user                                         | 204     |
| 5  | GET    | `/me`                  | 🔒   | Current user (+ email, profile)                                               | 200     |
| 6  | PUT    | `/me`                  | 🔒   | Replace username, email, name                                                 | 200     |
| 7  | PATCH  | `/me`                  | 🔒   | Update username / email / name                                                | 200     |
| 8  | DELETE | `/me`                  | 🔒   | Delete own account (own projects deleted, tasks unassigned)                   | 204     |
| 9  | PUT    | `/me/password`         | 🔒   | Change password (revokes old tokens, returns a new pair)                      | 200     |
| 10 | GET    | `/me/stats`            | 🔒   | Dashboard: owned projects, my tasks by status, overdue, due this week         | 200     |
| 11 | GET    | `/me/projects`         | 🔒   | My projects (public + private), project list params                           | 200     |
| 12 | GET    | `/me/tasks`            | 🔒   | Tasks assigned to me, task list params                                        | 200     |
| 13 | GET    | `/me/profile`          | 🔒   | My profile                                                                    | 200     |
| 14 | POST   | `/me/profile`          | 🔒   | Create my profile                                                             | 201     |
| 15 | PUT    | `/me/profile`          | 🔒   | Replace my profile                                                            | 200     |
| 16 | PATCH  | `/me/profile`          | 🔒   | Update my profile                                                             | 200     |
| 17 | DELETE | `/me/profile`          | 🔒   | Delete my profile                                                             | 204     |
| 18 | GET    | `/users`               | 🔓   | List / search users                                                           | 200     |
| 19 | GET    | `/users/{id}`          | 🔓   | Get user                                                                      | 200     |
| 20 | GET    | `/users/{id}/profile`  | 🔓   | User's profile                                                                | 200     |
| 21 | GET    | `/users/{id}/projects` | 👤   | Visible projects owned by the user                                            | 200     |
| 22 | GET    | `/users/{id}/tasks`    | 👤   | Visible tasks assigned to the user                                            | 200     |
| 23 | GET    | `/projects`            | 👤   | List / search visible projects                                                | 200     |
| 24 | POST   | `/projects`            | 🔒   | Create project (owner = me)                                                   | 201     |
| 25 | GET    | `/projects/{id}`       | 👤   | Project with owner and task count                                             | 200     |
| 26 | PUT    | `/projects/{id}`       | 🔒   | Replace project (owner)                                                       | 200     |
| 27 | PATCH  | `/projects/{id}`       | 🔒   | Update project, toggle `is_public`, transfer ownership (owner)                | 200     |
| 28 | DELETE | `/projects/{id}`       | 🔒   | Delete project and its tasks (owner)                                          | 204     |
| 29 | GET    | `/projects/{id}/tasks` | 👤   | Tasks of a project, task list params                                          | 200     |
| 30 | POST   | `/projects/{id}/tasks` | 🔒   | Create task in project (owner)                                                | 201     |
| 31 | GET    | `/tasks`               | 👤   | Search all visible tasks, task list params                                    | 200     |
| 32 | GET    | `/tasks/{id}`          | 👤   | Get task                                                                      | 200     |
| 33 | PUT    | `/tasks/{id}`          | 🔒   | Replace task (project owner or assignee)                                      | 200     |
| 34 | PATCH  | `/tasks/{id}`          | 🔒   | Update task: status, assignee, tags, move to another own project              | 200     |
| 35 | DELETE | `/tasks/{id}`          | 🔒   | Delete task (project owner)                                                   | 204     |
| 36 | GET    | `/tags`                | 🔓   | List / search tags (`mine=true` needs auth)                                   | 200     |
| 37 | POST   | `/tags`                | 🔒   | Create tag (creator = me)                                                     | 201     |
| 38 | GET    | `/tags/{id}`           | 🔓   | Get tag                                                                       | 200     |
| 39 | PUT    | `/tags/{id}`           | 🔒   | Replace tag (creator)                                                         | 200     |
| 40 | PATCH  | `/tags/{id}`           | 🔒   | Update tag (creator)                                                          | 200     |
| 41 | DELETE | `/tags/{id}`           | 🔒   | Delete tag; it is removed from all tasks (creator)                            | 204     |
| 42 | GET    | `/tags/{id}/tasks`     | 👤   | Visible tasks with this tag, task list params                                 | 200     |

### Auth

#### `POST /auth/signup`
```json
{ "username": "john.doe", "email": "john@example.com", "name": "John Doe", "password": "<your password>" }
```
`201` → [User](#user). Errors: `409` username/email taken, `422` validation.

#### `POST /auth/login`
```json
{ "username": "john.doe", "password": "<your password>" }
```
`200` →
```json
{ "access_token": "eyJ...", "refresh_token": "eyJ...", "token_type": "bearer", "expires_in": 900 }
```
Errors: `401` invalid username or password.

#### `POST /auth/refresh`
`{ "refresh_token": "eyJ..." }` → `200` new token pair. `401` if invalid, expired, revoked or an access token.

#### `POST /auth/logout` 🔒
No body. `204`. All previously issued tokens of the user now return `401`.

### Current user (`/me`)

- `GET /me` → [UserMe](#userme).
- `PATCH /me` `{ "username": "new.name" }` (any of `username`, `email`, `name`); `PUT /me` needs all three. `409` if taken.
- `PUT /me/password` `{ "current_password": "...", "new_password": "..." }` → new token pair; `400` wrong current password.
- `DELETE /me` → `204`.
- `GET /me/stats` →
  ```json
  { "owned_projects": 3, "assigned_tasks": { "todo": 4, "in_progress": 2, "done": 7 }, "overdue_tasks": 1, "due_this_week": 2 }
  ```
- `GET /me/projects?q=&is_public=&sort=&limit=&offset=` → `ProjectOut[]`.
- `GET /me/tasks?status=&...` → `TaskOut[]` (all task filters).
- Profile (one-to-one): `GET | POST | PUT | PATCH | DELETE /me/profile`, body
  `{ "bio": "...", "job_title": "...", "location": "...", "website": "https://..." }` (all optional).
  `POST` → `409` if it already exists; the others → `404` if not created yet.

### Users

- `GET /users?q=kim&sort=-name&limit=20&offset=0` → `User[]`.
- `GET /users/{id}` → `User`; `GET /users/{id}/profile` → `Profile` (`404` if none).
- `GET /users/{id}/projects` (project params), `GET /users/{id}/tasks` (task params) — only what the caller may see.

### Projects

- `GET /projects?q=redesign&owner_id=3&is_public=true&sort=-created_at&limit=9&offset=0`
- `POST /projects` `{ "name": "Mobile app", "description": "optional", "is_public": false }` → `201 ProjectOut`.
- `GET /projects/{id}` → `ProjectDetail` (`404` if missing, or private and not visible).
- `PUT /projects/{id}` (`name`, `description`, `is_public`), `PATCH /projects/{id}` (any of `name`, `description`,
  `is_public`, `owner_id` – transfer ownership) → `ProjectOut`; `403` if not the owner.
- `DELETE /projects/{id}` → `204` (its tasks are deleted too).
- `GET /projects/{id}/tasks?status=todo&assignee_id=5&sort=-priority` → `TaskOut[]`.
- `POST /projects/{id}/tasks` (owner):
  ```json
  { "title": "Write README", "description": null, "status": "todo", "priority": 4,
    "due_date": "2026-12-20", "assignee_id": 5, "tag_ids": [1, 3] }
  ```
  Only `title` is required. Assigning a user to a task of a private project gives them read access to that project.

### Tasks

- `GET /tasks` — search across every visible project (see [task filters](#list-endpoints-filtering-search-sorting-pagination)).
- `GET /tasks/{id}` → `TaskOut`.
- `PUT /tasks/{id}` — same body as create (the project stays the same).
- `PATCH /tasks/{id}` — any of `title`, `description`, `status`, `priority`, `due_date`, `assignee_id` (nullable),
  `tag_ids`, `project_id` (moving requires owning both projects). Allowed for the project owner and the assignee.
- `DELETE /tasks/{id}` → `204` (project owner only).

### Tags

- `GET /tags?q=back&mine=true&sort=name`
- `POST /tags` `{ "name": "backend", "color": "#3b82f6" }` → `201 TagOut`; `409` duplicate name.
- `PUT | PATCH /tags/{id}`, `DELETE /tags/{id}` — creator only (`403` for others and for built-in tags).
- `GET /tags/{id}/tasks` — visible tasks with this tag (task params).

## Data objects

#### User
`{ "id": 1, "username": "john.doe", "name": "John Doe", "created_at": "2026-12-12T10:00:00Z" }`

#### UserMe
User + `"email": "john@example.com"`, `"profile": Profile | null`.

#### Profile
`{ "user_id": 1, "bio": null, "job_title": "Developer", "location": "Almaty", "website": null, "updated_at": "..." }`

#### ProjectOut
`{ "id": 7, "name": "Mobile app", "description": null, "is_public": true, "owner_id": 1, "created_at": "..." }`

`ProjectDetail` = ProjectOut + `"owner": User`, `"task_count": 12`.

#### TaskOut
```json
{
  "id": 42, "title": "Write README", "description": null, "status": "in_progress", "priority": 4,
  "due_date": "2026-12-20", "project_id": 7, "assignee_id": 5,
  "project": { "id": 7, "name": "Mobile app", "is_public": true },
  "assignee": { "id": 5, "username": "jane", "name": "Jane", "created_at": "..." },
  "tags": [ { "id": 1, "name": "backend", "color": "#3b82f6", "created_by_id": null, "created_at": "..." } ],
  "created_at": "...", "updated_at": "..."
}
```

#### TagOut
`{ "id": 1, "name": "backend", "color": "#3b82f6", "created_by_id": 5, "created_at": "..." }` —
`created_by_id: null` means a built-in tag.
