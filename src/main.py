from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse

from db import DBManager
from listing import TOTAL_HEADER
from routers import auth, me, members, projects, tags, tasks, users
from settings import get_settings

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    db_manager = DBManager(settings.POSTGRES_URL)
    await db_manager.connect()
    try:
        yield {
            "db_manager": db_manager,
        }
    finally:
        await db_manager.disconnect()


simple_app = FastAPI(
    title="Task Tracker API",
    version="2.0.0",
    description=(
        "Team task tracker: users plan **projects**, split them into **tasks** "
        "(kanban: todo / in progress / done), invite teammates, assign tasks and "
        "label them with **tags**.\n\n"
        "* Everything is private: there is no public content. Guests can only "
        "sign up and log in.\n"
        "* A project is visible only to its owner and to users who **accepted an "
        "invitation** (`POST /projects/{id}/invitations` -> "
        "`POST /me/invitations/{id}/accept`).\n"
        "* Requests require a JWT access token in the `Authorization` header "
        "(`Bearer` scheme, token from `POST /auth/login`).\n"
        "* List endpoints support filtering, search (`q`), sorting (`sort=field` "
        "or `sort=-field`) and pagination (`limit`, `offset`); the total number "
        "of matches is returned in the `X-Total-Count` response header."
    ),
    lifespan=lifespan,
)
simple_app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=[TOTAL_HEADER],
)
simple_app.include_router(auth.router)
simple_app.include_router(me.router)
simple_app.include_router(users.router)
simple_app.include_router(projects.router)
simple_app.include_router(members.router)
simple_app.include_router(tasks.router)
simple_app.include_router(tags.router)


@simple_app.get("/health", tags=["health"])
async def health_check():
    return {"status": "ok", "timestamp": datetime.now(tz=UTC).isoformat()}


@simple_app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    # Don't leak internals to the client
    return JSONResponse(status_code=500, content={"detail": "Internal Server Error"})


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        simple_app,
        host=settings.SERVICE_HOST,
        port=settings.SERVICE_PORT,
        loop="uvloop",
        http="httptools",
    )
