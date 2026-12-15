# Task Tracker — API documentation

Base URL: `http://localhost:8000` (directly) or `http://localhost:3000/api` (through the frontend's nginx proxy).
All bodies are JSON. Interactive OpenAPI docs: **`/docs`** (Swagger UI, click *Authorize* and paste an access token)
and **`/redoc`**; raw schema at `/openapi.json`.

Legend: 🔓 no token needed (only health + sign up / log in / refresh) · 🔒 requires
`Authorization: Bearer <access_token>`.

**There is no public content.** Every project is private: it is visible only to its owner and to users who accepted an
invitation to it. Guests can only register and log in.

## Contents

1. [Authentication](#authentication)
2. [Permissions and visibility](#permissions-and-visibility)
3. [List endpoints: filtering, search, sorting, pagination](#list-endpoints-filtering-search-sorting-pagination)
4. [Errors](#errors)
5. [Validation rules](#validation-rules)
6. [Endpoints](#endpoints) — [auth](#auth) · [me](#current-user-me) · [users](#users) · [projects](#projects) · [members & invitations](#members--invitations) · [tasks](#tasks) · [tags](#tags)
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

The JWT secret, database credentials etc. come from environment variables (`.env`, never committed — see `.env.example`).
There are no demo accounts: seeded content belongs to locked accounts that nobody can log in to, and every user
registers through `/auth/signup`.

## Permissions and visibility

A **participant** of a project is its owner or a user with an *accepted* invitation (member).

| Resource            | Read                                                         | Create                       | Update / delete                                                     |
|---------------------|--------------------------------------------------------------|------------------------------|---------------------------------------------------------------------|
| Project             | participants                                                 | any user 🔒                  | owner only (`403` for members)                                      |
| Members             | participants (`GET /projects/{id}/members`)                  | owner invites by username    | owner removes members; a member can leave; the owner cannot leave   |
| Invitation          | owner (project side), invited user (`/me/invitations`)       | project owner                | owner cancels; invited user accepts or declines                     |
| Task                | participants                                                 | participants                 | edit / move / (re)assign: participants; delete: owner               |
| Tag                 | any logged-in user                                           | any user 🔒                  | only the creator; seeded (built-in) tags are read-only              |
| User / profile      | any logged-in user (email only via `/me`)                    | `/auth/signup`               | only yourself via `/me`                                             |

Tasks can be assigned only to participants of the project (`422` otherwise). When a member leaves or is removed, their
tasks in that project become unassigned. Projects you do not participate in answer **`404`** rather than `403`, so their
existence is not leaked.

**Invitation flow**

1. Owner: `POST /projects/{id}/invitations` `{ "username": "jane" }` → `201` invitation with `status: "pending"`.
2. Jane: `GET /me/invitations` → sees it; `POST /me/invitations/{invitation_id}/accept` → `status: "accepted"`, the
   project now appears in her `GET /projects` and she can work on its tasks
   (or `POST /me/invitations/{invitation_id}/decline` → `204`, invitation removed, may be re-sent later).
3. Owner: `GET /projects/{id}/invitations` (pending), `DELETE /projects/{id}/invitations/{invitation_id}` (withdraw),
   `DELETE /projects/{id}/members/{user_id}` (remove member). A member leaves with their own `user_id`.

**Guest vs. authenticated user**

| Guest                                         | Logged-in user                                                                                  |
|-----------------------------------------------|-------------------------------------------------------------------------------------------------|
| Landing page, sign up, log in                 | Dashboard (`/me/stats`), own projects (CRUD), projects joined by invitation                      |
| Every data endpoint answers `401`             | Invite teammates, accept / decline invitations, manage members                                   |
| —                                             | Tasks (CRUD, assign to members, move between own projects), search & filters                     |
| —                                             | Tags (create, edit/delete own), account: profile (1:1) CRUD, username/email/password, logout     |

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
| `GET /projects`, `/me/projects`, `/users/{id}/projects`                                      | `q` (name, description), `owner_id`, `role` (`owner` / `member`)                                                                            | `id`, `name`, `created_at`                                            |
| `GET /tasks`, `/projects/{id}/tasks`, `/me/tasks`, `/users/{id}/tasks`, `/tags/{id}/tasks`   | `q` (title, description), `status`, `priority`, `min_priority`, `project_id`, `assignee_id`, `unassigned`, `tag_id`, `due_from`, `due_to`, `overdue` | `id`, `title`, `status`, `priority`, `due_date`, `created_at`, `updated_at` |
| `GET /users`                                                                                 | `q` (username, name)                                                                                                                        | `id`, `username`, `name`, `created_at`                                |
| `GET /tags`                                                                                  | `q` (name), `mine=true` (own tags only)                                                                                                     | `id`, `name`, `created_at` (default `name`)                           |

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
| `400`  | Wrong current password on password change; the owner tries to leave own project          | `{"detail": "Current password is incorrect"}`                                    |
| `401`  | Missing / invalid / expired / revoked token; wrong login credentials                     | `{"detail": "Not authenticated"}`                                                |
| `403`  | Authenticated, but not allowed (not the owner / creator, built-in tag)                   | `{"detail": "Only the project owner can do this"}`                               |
| `404`  | Resource does not exist **or you are not a participant of the project**                  | `{"detail": "Project 42 not found"}`                                             |
| `409`  | Username / email / tag name taken; profile exists; user already invited / member         | `{"detail": "User with this username already exists"}`                           |
| `422`  | Validation failed, unknown fields, referenced id / username does not exist, non-member assignee | `{"detail": [{"loc": ["query", "sort"], "msg": "Input should be 'id', ..."}]}`   |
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

51 endpoints (50 + health check). All except 0–3 require a token.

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
| 8  | DELETE | `/me`                  | 🔒   | Delete own account (own projects + memberships deleted, tasks unassigned)     | 204     |
| 9  | PUT    | `/me/password`         | 🔒   | Change password (revokes old tokens, returns a new pair)                      | 200     |
| 10 | GET    | `/me/stats`            | 🔒   | Dashboard: owned/joined projects, invitations, my tasks by status, overdue    | 200     |
| 11 | GET    | `/me/projects`         | 🔒   | Projects I own, project list params                                           | 200     |
| 12 | GET    | `/me/tasks`            | 🔒   | Tasks assigned to me, task list params                                        | 200     |
| 13 | GET    | `/me/profile`          | 🔒   | My profile                                                                    | 200     |
| 14 | POST   | `/me/profile`          | 🔒   | Create my profile                                                             | 201     |
| 15 | PUT    | `/me/profile`          | 🔒   | Replace my profile                                                            | 200     |
| 16 | PATCH  | `/me/profile`          | 🔒   | Update my profile                                                             | 200     |
| 17 | DELETE | `/me/profile`          | 🔒   | Delete my profile                                                             | 204     |
| 18 | GET    | `/users`               | 🔒   | List / search users (people to invite)                                        | 200     |
| 19 | GET    | `/users/{id}`          | 🔒   | Get user                                                                      | 200     |
| 20 | GET    | `/users/{id}/profile`  | 🔒   | User's profile                                                                | 200     |
| 21 | GET    | `/users/{id}/projects` | 🔒   | Projects owned by the user that I participate in                              | 200     |
| 22 | GET    | `/users/{id}/tasks`    | 🔒   | Tasks assigned to the user in my projects                                     | 200     |
| 23 | GET    | `/projects`            | 🔒   | Projects I own or joined (`role=owner|member`)                                | 200     |
| 24 | POST   | `/projects`            | 🔒   | Create project (owner = me)                                                   | 201     |
| 25 | GET    | `/projects/{id}`       | 🔒   | Project with owner, task/member count and my role                            | 200     |
| 26 | PUT    | `/projects/{id}`       | 🔒   | Replace project (owner)                                                       | 200     |
| 27 | PATCH  | `/projects/{id}`       | 🔒   | Update project, transfer ownership to a member (owner)                        | 200     |
| 28 | DELETE | `/projects/{id}`       | 🔒   | Delete project and its tasks (owner)                                          | 204     |
| 29 | GET    | `/projects/{id}/tasks` | 🔒   | Tasks of a project, task list params                                          | 200     |
| 30 | POST   | `/projects/{id}/tasks` | 🔒   | Create task in project (participants)                                         | 201     |
| 31 | GET    | `/tasks`               | 🔒   | Search tasks of all my projects, task list params                             | 200     |
| 32 | GET    | `/tasks/{id}`          | 🔒   | Get task                                                                      | 200     |
| 33 | PUT    | `/tasks/{id}`          | 🔒   | Replace task (participants)                                                   | 200     |
| 34 | PATCH  | `/tasks/{id}`          | 🔒   | Update task: status, assignee, tags, move to another of my projects           | 200     |
| 35 | DELETE | `/tasks/{id}`          | 🔒   | Delete task (project owner)                                                   | 204     |
| 36 | GET    | `/tags`                | 🔒   | List / search tags (`mine=true` = my tags)                                    | 200     |
| 37 | POST   | `/tags`                | 🔒   | Create tag (creator = me)                                                     | 201     |
| 38 | GET    | `/tags/{id}`           | 🔒   | Get tag                                                                       | 200     |
| 39 | PUT    | `/tags/{id}`           | 🔒   | Replace tag (creator)                                                         | 200     |
| 40 | PATCH  | `/tags/{id}`           | 🔒   | Update tag (creator)                                                          | 200     |
| 41 | DELETE | `/tags/{id}`           | 🔒   | Delete tag; it is removed from all tasks (creator)                            | 204     |
| 42 | GET    | `/tags/{id}/tasks`     | 🔒   | Tasks with this tag in my projects, task list params                          | 200     |
| 43 | GET    | `/projects/{id}/members`                     | 🔒 | Owner + accepted members (participants)                   | 200 |
| 44 | DELETE | `/projects/{id}/members/{user_id}`           | 🔒 | Remove member (owner) or leave (own id)                   | 204 |
| 45 | GET    | `/projects/{id}/invitations`                 | 🔒 | Pending invitations of the project (owner)                | 200 |
| 46 | POST   | `/projects/{id}/invitations`                 | 🔒 | Invite a user by username (owner)                         | 201 |
| 47 | DELETE | `/projects/{id}/invitations/{invitation_id}` | 🔒 | Withdraw a pending invitation (owner)                     | 204 |
| 48 | GET    | `/me/invitations`                            | 🔒 | Invitations waiting for my answer                         | 200 |
| 49 | POST   | `/me/invitations/{invitation_id}/accept`     | 🔒 | Accept → become a member                                  | 200 |
| 50 | POST   | `/me/invitations/{invitation_id}/decline`    | 🔒 | Decline → invitation removed                              | 204 |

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
  { "owned_projects": 3, "member_projects": 2, "pending_invitations": 1,
    "assigned_tasks": { "todo": 4, "in_progress": 2, "done": 7 }, "overdue_tasks": 1, "due_this_week": 2 }
  ```
- `GET /me/projects?q=&sort=&limit=&offset=` → `ProjectOut[]` (projects I own).
- `GET /me/invitations` → `Invitation[]`; `POST /me/invitations/{id}/accept` → `Invitation`; `POST /me/invitations/{id}/decline` → `204`.
- `GET /me/tasks?status=&...` → `TaskOut[]` (all task filters).
- Profile (one-to-one): `GET | POST | PUT | PATCH | DELETE /me/profile`, body
  `{ "bio": "...", "job_title": "...", "location": "...", "website": "https://..." }` (all optional).
  `POST` → `409` if it already exists; the others → `404` if not created yet.

### Users

- `GET /users?q=kim&sort=-name&limit=20&offset=0` → `User[]` (used to find people to invite).
- `GET /users/{id}` → `User`; `GET /users/{id}/profile` → `Profile` (`404` if none).
- `GET /users/{id}/projects` (project params), `GET /users/{id}/tasks` (task params) — only inside projects you participate in.

### Projects

- `GET /projects?q=redesign&role=member&sort=-created_at&limit=9&offset=0`
- `POST /projects` `{ "name": "Mobile app", "description": "optional" }` → `201 ProjectOut`.
- `GET /projects/{id}` → `ProjectDetail` (`404` if missing or you are not a participant).
- `PUT /projects/{id}` (`name`, `description`), `PATCH /projects/{id}` (any of `name`, `description`,
  `owner_id` – transfer ownership to an accepted member; the old owner becomes a member) → `ProjectOut`; `403` if not the owner.
- `DELETE /projects/{id}` → `204` (its tasks are deleted too).
- `GET /projects/{id}/tasks?status=todo&assignee_id=5&sort=-priority` → `TaskOut[]`.
- `POST /projects/{id}/tasks` (any participant):
  ```json
  { "title": "Write README", "description": null, "status": "todo", "priority": 4,
    "due_date": "2026-12-20", "assignee_id": 5, "tag_ids": [1, 3] }
  ```
  Only `title` is required. `assignee_id` must be the owner or an accepted member (`422` otherwise).

### Members & invitations

- `GET /projects/{id}/members` → `Member[]` (owner first): `{ "user": User, "role": "owner" | "member", "joined_at": "..." }`.
- `DELETE /projects/{id}/members/{user_id}` → `204`. Owner removes anyone; a member may remove only themselves (leave);
  `400` for the owner, `403` member removing someone else, `404` not a member. Their tasks become unassigned.
- `GET /projects/{id}/invitations` → pending `Invitation[]` (owner).
- `POST /projects/{id}/invitations` `{ "username": "jane" }` → `201 Invitation`. `403` not owner, `409` already
  member/invited, `422` unknown username or yourself.
- `DELETE /projects/{id}/invitations/{invitation_id}` → `204` (owner; `404` if not pending).
- `GET /me/invitations`, `POST /me/invitations/{id}/accept` (`200 Invitation`, status `accepted`),
  `POST /me/invitations/{id}/decline` (`204`). `404` if the invitation is not yours or already answered.

### Tasks

- `GET /tasks` — search across every visible project (see [task filters](#list-endpoints-filtering-search-sorting-pagination)).
- `GET /tasks/{id}` → `TaskOut`.
- `PUT /tasks/{id}` — same body as create (the project stays the same).
- `PATCH /tasks/{id}` — any of `title`, `description`, `status`, `priority`, `due_date`, `assignee_id` (nullable),
  `tag_ids`, `project_id` (moving requires participating in both projects). Allowed for every participant.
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
`{ "id": 7, "name": "Mobile app", "description": null, "owner_id": 1, "created_at": "..." }`

`ProjectDetail` = ProjectOut + `"owner": User`, `"task_count": 12`, `"member_count": 2`, `"role": "owner" | "member"`.

#### Invitation
```json
{
  "id": 3, "status": "pending",
  "project": { "id": 7, "name": "Mobile app" },
  "user": { "id": 5, "username": "jane", "name": "Jane", "created_at": "..." },
  "invited_by": { "id": 1, "username": "john.doe", "name": "John Doe", "created_at": "..." },
  "created_at": "...", "responded_at": null
}
```

#### TaskOut
```json
{
  "id": 42, "title": "Write README", "description": null, "status": "in_progress", "priority": 4,
  "due_date": "2026-12-20", "project_id": 7, "assignee_id": 5,
  "project": { "id": 7, "name": "Mobile app" },
  "assignee": { "id": 5, "username": "jane", "name": "Jane", "created_at": "..." },
  "tags": [ { "id": 1, "name": "backend", "color": "#3b82f6", "created_by_id": null, "created_at": "..." } ],
  "created_at": "...", "updated_at": "..."
}
```

#### TagOut
`{ "id": 1, "name": "backend", "color": "#3b82f6", "created_by_id": 5, "created_at": "..." }` —
`created_by_id: null` means a built-in tag.
