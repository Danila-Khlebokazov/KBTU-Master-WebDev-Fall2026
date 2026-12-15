from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import DBSession, Project, Task, User
from dependencies import AUTH_RESPONSES, FORBIDDEN, CurrentUser, forbid
from listing import list_tasks_page
from permissions import (
    ensure_assignable,
    get_visible_task,
    is_participant,
    task_visible,
)
from routers.tags import resolve_tags
from schemas import ID, TaskCreate, TaskOut, TaskQuery, TaskUpdate

router = APIRouter(prefix="/tasks", tags=["tasks"], responses=AUTH_RESPONSES)

NOT_FOUND = {404: {"description": "Task not found (or you are not a project member)"}}
WRITE_ERRORS = {**AUTH_RESPONSES, **FORBIDDEN, **NOT_FOUND}


async def project_owner_id(session: AsyncSession, project_id: int) -> int | None:
    return await session.scalar(
        select(Project.owner_id).where(Project.id == project_id)
    )


async def apply_task_changes(
    session: AsyncSession, task: Task, data: dict, user: User
) -> Task:
    """Participants (owner + members) edit tasks; moves need membership in both."""
    target_project = data.get("project_id", task.project_id)
    if target_project != task.project_id and not await is_participant(
        session, target_project, user.id
    ):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Project {target_project} does not exist or you are not a member",
        )
    assignee = data.get("assignee_id", task.assignee_id)
    if "assignee_id" in data or target_project != task.project_id:
        await ensure_assignable(session, target_project, assignee)
    if "tag_ids" in data:
        task.tags = await resolve_tags(session, data.pop("tag_ids"))
    for field, value in data.items():
        setattr(task, field, value)
    await session.commit()
    await session.refresh(task)
    return task


@router.get(
    "",
    response_model=list[TaskOut],
    description="Total number of matches is returned in the `X-Total-Count` header.",
)
async def list_tasks(
    session: DBSession,
    response: Response,
    user: CurrentUser,
    params: Annotated[TaskQuery, Query()],
):
    """Search tasks of all projects I own or joined."""
    return await list_tasks_page(session, response, params, task_visible(user))


@router.get("/{task_id}", response_model=TaskOut, responses=NOT_FOUND)
async def get_task(task_id: ID, session: DBSession, user: CurrentUser):
    return await get_visible_task(session, task_id, user)


@router.put("/{task_id}", response_model=TaskOut, responses=WRITE_ERRORS)
async def replace_task(
    task_id: ID, payload: TaskCreate, user: CurrentUser, session: DBSession
):
    """Replace all editable fields of a task (project stays the same)."""
    task = await get_visible_task(session, task_id, user)
    return await apply_task_changes(session, task, payload.model_dump(), user)


@router.patch("/{task_id}", response_model=TaskOut, responses=WRITE_ERRORS)
async def update_task(
    task_id: ID, payload: TaskUpdate, user: CurrentUser, session: DBSession
):
    task = await get_visible_task(session, task_id, user)
    return await apply_task_changes(
        session, task, payload.model_dump(exclude_unset=True), user
    )


@router.delete(
    "/{task_id}", status_code=status.HTTP_204_NO_CONTENT, responses=WRITE_ERRORS
)
async def delete_task(task_id: ID, user: CurrentUser, session: DBSession):
    task = await get_visible_task(session, task_id, user)
    if await project_owner_id(session, task.project_id) != user.id:
        raise forbid("Only the project owner can delete tasks")
    await session.delete(task)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
