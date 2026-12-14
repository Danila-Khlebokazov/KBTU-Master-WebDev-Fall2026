from typing import Annotated

from fastapi import APIRouter, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db import DBSession, Project, Task, User, ensure_exists
from dependencies import AUTH_RESPONSES, FORBIDDEN, CurrentUser, OptionalUser, forbid
from listing import list_tasks_page
from permissions import get_visible_task, task_visible
from routers.tags import resolve_tags
from schemas import ID, TaskCreate, TaskOut, TaskQuery, TaskUpdate

router = APIRouter(prefix="/tasks", tags=["tasks"])

NOT_FOUND = {404: {"description": "Task not found (or in a private project)"}}
WRITE_ERRORS = {**AUTH_RESPONSES, **FORBIDDEN, **NOT_FOUND}


async def project_owner_id(session: AsyncSession, project_id: int) -> int | None:
    return await session.scalar(
        select(Project.owner_id).where(Project.id == project_id)
    )


async def get_editable_task(session: AsyncSession, task_id: int, user: User) -> Task:
    """Project owner or the assignee may edit a task."""
    task = await get_visible_task(session, task_id, user)
    if user.id not in (
        await project_owner_id(session, task.project_id),
        task.assignee_id,
    ):
        raise forbid("Only the project owner or the assignee can edit this task")
    return task


async def apply_task_changes(
    session: AsyncSession, task: Task, data: dict, user: User
) -> Task:
    if "project_id" in data and data["project_id"] != task.project_id:
        await ensure_exists(session, Project, data["project_id"], "Project")
        owners = {
            await project_owner_id(session, task.project_id),
            await project_owner_id(session, data["project_id"]),
        }
        if owners != {user.id}:
            raise forbid("You must own both projects to move a task")
    if "assignee_id" in data and data["assignee_id"] != task.assignee_id:
        # Assignment grants access to private projects, so only the owner decides;
        # an assignee may only unassign themselves.
        is_owner = await project_owner_id(session, task.project_id) == user.id
        if not is_owner and data["assignee_id"] is not None:
            raise forbid("Only the project owner can assign tasks")
    if data.get("assignee_id") is not None:
        await ensure_exists(session, User, data["assignee_id"], "Assignee")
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
    user: OptionalUser,
    params: Annotated[TaskQuery, Query()],
):
    """Search all tasks the caller can see (guests: tasks of public projects)."""
    return await list_tasks_page(session, response, params, task_visible(user))


@router.get("/{task_id}", response_model=TaskOut, responses=NOT_FOUND)
async def get_task(task_id: ID, session: DBSession, user: OptionalUser):
    return await get_visible_task(session, task_id, user)


@router.put("/{task_id}", response_model=TaskOut, responses=WRITE_ERRORS)
async def replace_task(
    task_id: ID, payload: TaskCreate, user: CurrentUser, session: DBSession
):
    """Replace all editable fields of a task (project stays the same)."""
    task = await get_editable_task(session, task_id, user)
    return await apply_task_changes(session, task, payload.model_dump(), user)


@router.patch("/{task_id}", response_model=TaskOut, responses=WRITE_ERRORS)
async def update_task(
    task_id: ID, payload: TaskUpdate, user: CurrentUser, session: DBSession
):
    task = await get_editable_task(session, task_id, user)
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
