from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy import select

from db import DBSession, Profile, Project, Task, User, get_or_404
from dependencies import AUTH_RESPONSES, CurrentUser
from listing import USER_COLUMNS, list_tasks_page, paginate, search, where_all
from permissions import project_visible, task_visible
from routers.projects import list_projects_page
from schemas import (
    ID,
    ProfileOut,
    ProjectOut,
    ProjectQuery,
    TaskOut,
    TaskQuery,
    UserOut,
    UserQuery,
)

# Users are created via POST /auth/signup and managed by their owner via /me.
router = APIRouter(prefix="/users", tags=["users"], responses=AUTH_RESPONSES)

NOT_FOUND = {404: {"description": "User not found"}}
TOTAL = "Total number of matches is returned in the `X-Total-Count` header."


@router.get("", response_model=list[UserOut], description=TOTAL)
async def list_users(
    session: DBSession,
    response: Response,
    user: CurrentUser,
    params: Annotated[UserQuery, Query()],
):
    """Find people to invite (search by username or name)."""
    query = where_all(select(User), search(params.q, User.username, User.name))
    return await paginate(
        session, query, response, params, params.sort, USER_COLUMNS, User.id
    )


@router.get("/{user_id}", response_model=UserOut, responses=NOT_FOUND)
async def get_user(user_id: ID, session: DBSession, user: CurrentUser):
    return await get_or_404(session, User, user_id, "User")


@router.get(
    "/{user_id}/profile",
    response_model=ProfileOut,
    responses={404: {"description": "User or profile not found"}},
)
async def get_user_profile(user_id: ID, session: DBSession, user: CurrentUser):
    await get_or_404(session, User, user_id, "User")
    profile = await session.get(Profile, user_id)
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"User {user_id} has no profile")
    return profile


@router.get(
    "/{user_id}/projects",
    response_model=list[ProjectOut],
    responses=NOT_FOUND,
    description="Projects owned by the user that you also participate in. " + TOTAL,
)
async def list_user_projects(
    user_id: ID,
    session: DBSession,
    response: Response,
    viewer: CurrentUser,
    params: Annotated[ProjectQuery, Query()],
):
    await get_or_404(session, User, user_id, "User")
    return await list_projects_page(
        session,
        response,
        params,
        viewer,
        Project.owner_id == user_id,
        project_visible(viewer),
    )


@router.get(
    "/{user_id}/tasks",
    response_model=list[TaskOut],
    responses=NOT_FOUND,
    description="Tasks assigned to the user in projects you participate in. " + TOTAL,
)
async def list_user_tasks(
    user_id: ID,
    session: DBSession,
    response: Response,
    viewer: CurrentUser,
    params: Annotated[TaskQuery, Query()],
):
    await get_or_404(session, User, user_id, "User")
    return await list_tasks_page(
        session, response, params, Task.assignee_id == user_id, task_visible(viewer)
    )
