"""Shared filtering / sorting / pagination helpers for list endpoints."""

from collections.abc import Sequence
from typing import Any

from fastapi import Response
from sqlalchemy import ColumnElement, Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from db import Project, Task, User, task_tags
from schemas import ListQuery, TaskQuery, TaskStatus

TOTAL_HEADER = "X-Total-Count"


def search(text: str | None, *columns: Any) -> ColumnElement[bool] | None:
    text = (text or "").strip()
    if not text:
        return None
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return or_(*(col.ilike(f"%{escaped}%", escape="\\") for col in columns))


def where_all(query: Select, *conditions: ColumnElement[bool] | None) -> Select:
    for condition in conditions:
        if condition is not None:
            query = query.where(condition)
    return query


async def paginate(
    session: AsyncSession,
    query: Select,
    response: Response,
    params: ListQuery,
    sort: str,
    columns: dict[str, Any],
    tiebreaker: Any,
) -> Sequence[Any]:
    """Count all matches (X-Total-Count header), then return one sorted page."""
    total = await session.scalar(
        select(func.count()).select_from(query.order_by(None).subquery())
    )
    response.headers[TOTAL_HEADER] = str(total)

    descending = sort.startswith("-")
    column = columns[sort.removeprefix("-")]
    order = column.desc().nulls_last() if descending else column.asc().nulls_last()
    tie = tiebreaker.desc() if descending else tiebreaker.asc()
    page = query.order_by(order, tie).limit(params.limit).offset(params.offset)
    return (await session.scalars(page)).all()


# Projects / tasks
PROJECT_COLUMNS = {
    "id": Project.id,
    "name": func.lower(Project.name),
    "created_at": Project.created_at,
}
TASK_COLUMNS = {
    "id": Task.id,
    "title": func.lower(Task.title),
    "status": Task.status,
    "priority": Task.priority,
    "due_date": Task.due_date,
    "created_at": Task.created_at,
    "updated_at": Task.updated_at,
}
USER_COLUMNS = {
    "id": User.id,
    "username": User.username,
    "name": func.lower(User.name),
    "created_at": User.created_at,
}


def task_filters(params: TaskQuery) -> list[ColumnElement[bool] | None]:
    today = func.current_date()
    return [
        search(params.q, Task.title, Task.description),
        Task.status == params.status if params.status else None,
        Task.priority == params.priority if params.priority else None,
        Task.priority >= params.min_priority if params.min_priority else None,
        Task.project_id == params.project_id if params.project_id else None,
        Task.assignee_id == params.assignee_id if params.assignee_id else None,
        Task.assignee_id.is_(None) if params.unassigned else None,
        Task.assignee_id.is_not(None) if params.unassigned is False else None,
        Task.id.in_(
            select(task_tags.c.task_id).where(task_tags.c.tag_id == params.tag_id)
        )
        if params.tag_id
        else None,
        Task.due_date >= params.due_from if params.due_from else None,
        Task.due_date <= params.due_to if params.due_to else None,
        (Task.due_date < today) & (Task.status != TaskStatus.DONE)
        if params.overdue
        else None,
        (
            (Task.due_date >= today)
            | Task.due_date.is_(None)
            | (Task.status == TaskStatus.DONE)
        )
        if params.overdue is False
        else None,
    ]


async def list_tasks_page(
    session: AsyncSession,
    response: Response,
    params: TaskQuery,
    *conditions: ColumnElement[bool] | None,
) -> Sequence[Task]:
    query = where_all(select(Task), *conditions, *task_filters(params))
    return await paginate(
        session, query, response, params, params.sort, TASK_COLUMNS, Task.id
    )
