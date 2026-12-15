"""Visibility rules shared by all endpoints that return projects or tasks.

There is no public content: every project is private.
A project (and its tasks) is visible only to its *participants*:
the owner and users who accepted an invitation to the project.
"""

from fastapi import HTTPException, status
from sqlalchemy import ColumnElement, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from db import Project, ProjectMember, Task, User

PENDING = "pending"
ACCEPTED = "accepted"


def member_project_ids(user_id: int):
    """Subquery: ids of projects where the user is an accepted member."""
    return select(ProjectMember.project_id).where(
        ProjectMember.user_id == user_id, ProjectMember.status == ACCEPTED
    )


def project_visible(user: User) -> ColumnElement[bool]:
    return or_(Project.owner_id == user.id, Project.id.in_(member_project_ids(user.id)))


def task_visible(user: User) -> ColumnElement[bool]:
    return Task.project_id.in_(select(Project.id).where(project_visible(user)))


async def is_participant(session: AsyncSession, project_id: int, user_id: int) -> bool:
    """Owner or accepted member of the project."""
    found = await session.scalar(
        select(Project.id).where(
            Project.id == project_id,
            or_(Project.owner_id == user_id, Project.id.in_(member_project_ids(user_id))),
        )
    )
    return found is not None


async def get_visible_project(
    session: AsyncSession, project_id: int, user: User
) -> Project:
    # Foreign projects answer 404 (not 403) so their existence is not leaked
    project = await session.scalar(
        select(Project).where(Project.id == project_id, project_visible(user))
    )
    if project is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"Project {project_id} not found"
        )
    return project


async def get_visible_task(session: AsyncSession, task_id: int, user: User) -> Task:
    task = await session.scalar(
        select(Task).where(Task.id == task_id, task_visible(user))
    )
    if task is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Task {task_id} not found")
    return task


async def ensure_assignable(
    session: AsyncSession, project_id: int, assignee_id: int | None
) -> None:
    """Tasks may be assigned only to the owner or accepted members (422 otherwise)."""
    if assignee_id is None:
        return
    if not await is_participant(session, project_id, assignee_id):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"User {assignee_id} is not a member of this project",
        )
