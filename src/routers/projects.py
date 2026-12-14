from typing import Annotated

from fastapi import APIRouter, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from db import DBSession, Project, Task, User, ensure_exists
from dependencies import AUTH_RESPONSES, FORBIDDEN, CurrentUser, OptionalUser, forbid
from listing import PROJECT_COLUMNS, list_tasks_page, paginate, search, where_all
from permissions import get_visible_project, project_visible
from routers.tags import resolve_tags
from schemas import (
    ID,
    ProjectCreate,
    ProjectDetail,
    ProjectOut,
    ProjectQuery,
    ProjectUpdate,
    TaskCreate,
    TaskOut,
    TaskQuery,
)

router = APIRouter(prefix="/projects", tags=["projects"])

NOT_FOUND = {404: {"description": "Project not found (or private)"}}
WRITE_ERRORS = {**AUTH_RESPONSES, **FORBIDDEN, **NOT_FOUND}
LIST_DESCRIPTION = "Total number of matches is returned in the `X-Total-Count` header."


async def get_owned_project(
    session: AsyncSession, project_id: int, user: User
) -> Project:
    project = await get_visible_project(session, project_id, user)
    if project.owner_id != user.id:
        raise forbid("Only the project owner can do this")
    return project


def project_conditions(params: ProjectQuery):
    return [
        search(params.q, Project.name, Project.description),
        Project.owner_id == params.owner_id if params.owner_id else None,
        Project.is_public.is_(params.is_public)
        if params.is_public is not None
        else None,
    ]


async def list_projects_page(
    session: AsyncSession, response: Response, params: ProjectQuery, *conditions
):
    query = where_all(select(Project), *conditions, *project_conditions(params))
    return await paginate(
        session, query, response, params, params.sort, PROJECT_COLUMNS, Project.id
    )


@router.get("", response_model=list[ProjectOut], description=LIST_DESCRIPTION)
async def list_projects(
    session: DBSession,
    response: Response,
    user: OptionalUser,
    params: Annotated[ProjectQuery, Query()],
):
    """Guests see public projects; logged-in users also see their private ones."""
    return await list_projects_page(session, response, params, project_visible(user))


@router.post(
    "",
    response_model=ProjectOut,
    status_code=status.HTTP_201_CREATED,
    responses=AUTH_RESPONSES,
)
async def create_project(payload: ProjectCreate, user: CurrentUser, session: DBSession):
    """Create a project owned by the current user."""
    project = Project(**payload.model_dump(), owner_id=user.id)
    session.add(project)
    await session.commit()
    await session.refresh(project)
    return project


@router.get("/{project_id}", response_model=ProjectDetail, responses=NOT_FOUND)
async def get_project(project_id: ID, session: DBSession, user: OptionalUser):
    project = await get_visible_project(session, project_id, user)
    owner = await session.get(User, project.owner_id)
    task_count = await session.scalar(
        select(func.count()).select_from(Task).where(Task.project_id == project_id)
    )
    return ProjectDetail.model_validate(
        {
            **ProjectOut.model_validate(project).model_dump(),
            "owner": owner,
            "task_count": task_count,
        }
    )


@router.put("/{project_id}", response_model=ProjectOut, responses=WRITE_ERRORS)
async def replace_project(
    project_id: ID, payload: ProjectCreate, user: CurrentUser, session: DBSession
):
    project = await get_owned_project(session, project_id, user)
    for field, value in payload.model_dump().items():
        setattr(project, field, value)
    await session.commit()
    await session.refresh(project)
    return project


@router.patch("/{project_id}", response_model=ProjectOut, responses=WRITE_ERRORS)
async def update_project(
    project_id: ID, payload: ProjectUpdate, user: CurrentUser, session: DBSession
):
    project = await get_owned_project(session, project_id, user)
    data = payload.model_dump(exclude_unset=True)
    if "owner_id" in data:
        await ensure_exists(session, User, data["owner_id"], "Owner")
    for field, value in data.items():
        setattr(project, field, value)
    await session.commit()
    await session.refresh(project)
    return project


@router.delete(
    "/{project_id}", status_code=status.HTTP_204_NO_CONTENT, responses=WRITE_ERRORS
)
async def delete_project(project_id: ID, user: CurrentUser, session: DBSession):
    project = await get_owned_project(session, project_id, user)
    await session.delete(project)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/{project_id}/tasks",
    response_model=list[TaskOut],
    responses=NOT_FOUND,
    description=LIST_DESCRIPTION,
)
async def list_project_tasks(
    project_id: ID,
    session: DBSession,
    response: Response,
    user: OptionalUser,
    params: Annotated[TaskQuery, Query()],
):
    await get_visible_project(session, project_id, user)
    return await list_tasks_page(
        session, response, params, Task.project_id == project_id
    )


@router.post(
    "/{project_id}/tasks",
    response_model=TaskOut,
    status_code=status.HTTP_201_CREATED,
    responses=WRITE_ERRORS,
)
async def create_project_task(
    project_id: ID, payload: TaskCreate, user: CurrentUser, session: DBSession
):
    await get_owned_project(session, project_id, user)
    if payload.assignee_id is not None:
        await ensure_exists(session, User, payload.assignee_id, "Assignee")
    tags = await resolve_tags(session, payload.tag_ids)
    task = Task(
        **payload.model_dump(exclude={"tag_ids"}), project_id=project_id, tags=tags
    )
    session.add(task)
    await session.commit()
    await session.refresh(task)
    return task
