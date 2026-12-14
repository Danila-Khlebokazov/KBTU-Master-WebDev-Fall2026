"""Visibility rules shared by all endpoints that return projects or tasks.

- Public projects (and their tasks) are visible to everyone, including guests.
- Private projects are visible only to the owner and to users that are
  assigned to at least one task of the project.
"""

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from db import Project, Task, User


def project_visible(user: User | None) -> ColumnElement[bool]:
    if user is None:
        return Project.is_public.is_(True)
    return or_(
        Project.is_public.is_(True),
        Project.owner_id == user.id,
        Project.id.in_(select(Task.project_id).where(Task.assignee_id == user.id)),
    )


def task_visible(user: User | None) -> ColumnElement[bool]:
    return Task.project_id.in_(select(Project.id).where(project_visible(user)))


async def get_visible_project(
    session: AsyncSession, project_id: int, user: User | None
) -> Project:
    # Hidden projects answer 404 (not 403) so their existence is not leaked
    project = await session.scalar(
        select(Project).where(Project.id == project_id, project_visible(user))
    )
    if project is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"Project {project_id} not found"
        )
    return project


async def get_visible_task(
    session: AsyncSession, task_id: int, user: User | None
) -> Task:
    task = await session.scalar(
        select(Task).where(Task.id == task_id, task_visible(user))
    )
    if task is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Task {task_id} not found")
    return task
