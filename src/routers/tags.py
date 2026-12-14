from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from db import DBSession, Tag, Task, User, commit_or_409, get_or_404, task_tags
from dependencies import AUTH_RESPONSES, FORBIDDEN, CurrentUser, OptionalUser, forbid
from listing import list_tasks_page, paginate, search, where_all
from permissions import task_visible
from schemas import ID, TagCreate, TagOut, TagQuery, TagUpdate, TaskOut, TaskQuery

router = APIRouter(prefix="/tags", tags=["tags"])

NOT_FOUND = {404: {"description": "Tag not found"}}
CONFLICT = {409: {"description": "Tag with this name already exists"}}
DUPLICATE = "Tag with this name already exists"
WRITE_ERRORS = {**AUTH_RESPONSES, **FORBIDDEN, **NOT_FOUND}
TAG_COLUMNS = {"id": Tag.id, "name": func.lower(Tag.name), "created_at": Tag.created_at}


async def resolve_tags(session: AsyncSession, tag_ids: list[int]) -> list[Tag]:
    """Load tags by ids for a task; 422 if any id does not exist."""
    if not tag_ids:
        return []
    tags = (await session.scalars(select(Tag).where(Tag.id.in_(tag_ids)))).all()
    missing = sorted(set(tag_ids) - {t.id for t in tags})
    if missing:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"Tags {missing} do not exist"
        )
    return list(tags)


async def ensure_unique_name(
    session: AsyncSession, name: str, exclude_id: int | None = None
) -> None:
    query = select(Tag.id).where(Tag.name == name)
    if exclude_id is not None:
        query = query.where(Tag.id != exclude_id)
    if await session.scalar(query) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, DUPLICATE)


@router.get(
    "",
    response_model=list[TagOut],
    description="Total number of matches is returned in the `X-Total-Count` header.",
    responses=AUTH_RESPONSES,
)
async def list_tags(
    session: DBSession,
    response: Response,
    user: OptionalUser,
    params: Annotated[TagQuery, Query()],
):
    if params.mine and user is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Log in to filter your own tags",
            headers={"WWW-Authenticate": "Bearer"},
        )
    query = where_all(
        select(Tag),
        search(params.q, Tag.name),
        Tag.created_by_id == user.id if params.mine and user else None,
    )
    return await paginate(
        session, query, response, params, params.sort, TAG_COLUMNS, Tag.id
    )


@router.get("/{tag_id}", response_model=TagOut, responses=NOT_FOUND)
async def get_tag(tag_id: ID, session: DBSession):
    return await get_or_404(session, Tag, tag_id, "Tag")


@router.get(
    "/{tag_id}/tasks",
    response_model=list[TaskOut],
    responses=NOT_FOUND,
    description="Tasks with this tag that the caller can see. Supports all `/tasks` filters.",
)
async def list_tag_tasks(
    tag_id: ID,
    session: DBSession,
    response: Response,
    user: OptionalUser,
    params: Annotated[TaskQuery, Query()],
):
    await get_or_404(session, Tag, tag_id, "Tag")
    return await list_tasks_page(
        session,
        response,
        params,
        task_visible(user),
        Task.id.in_(select(task_tags.c.task_id).where(task_tags.c.tag_id == tag_id)),
    )


@router.post(
    "",
    response_model=TagOut,
    status_code=status.HTTP_201_CREATED,
    responses={**AUTH_RESPONSES, **CONFLICT},
)
async def create_tag(payload: TagCreate, user: CurrentUser, session: DBSession):
    await ensure_unique_name(session, payload.name)
    tag = Tag(**payload.model_dump(), created_by_id=user.id)
    session.add(tag)
    await commit_or_409(session, DUPLICATE)
    await session.refresh(tag)
    return tag


@router.put(
    "/{tag_id}",
    response_model=TagOut,
    responses={**WRITE_ERRORS, **CONFLICT},
)
async def replace_tag(
    tag_id: ID, payload: TagCreate, user: CurrentUser, session: DBSession
):
    return await _update(session, tag_id, payload.model_dump(), user)


@router.patch(
    "/{tag_id}",
    response_model=TagOut,
    responses={**WRITE_ERRORS, **CONFLICT},
)
async def update_tag(
    tag_id: ID, payload: TagUpdate, user: CurrentUser, session: DBSession
):
    return await _update(session, tag_id, payload.model_dump(exclude_unset=True), user)


async def get_own_tag(session: AsyncSession, tag_id: int, user: User) -> Tag:
    tag = await get_or_404(session, Tag, tag_id, "Tag")
    if tag.created_by_id is None:
        raise forbid("Built-in tags cannot be modified")
    if tag.created_by_id != user.id:
        raise forbid("Only the tag creator can modify this tag")
    return tag


async def _update(session: AsyncSession, tag_id: int, data: dict, user: User) -> Tag:
    tag = await get_own_tag(session, tag_id, user)
    if "name" in data:
        await ensure_unique_name(session, data["name"], exclude_id=tag_id)
    for field, value in data.items():
        setattr(tag, field, value)
    await commit_or_409(session, DUPLICATE)
    await session.refresh(tag)
    return tag


@router.delete(
    "/{tag_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=WRITE_ERRORS,
)
async def delete_tag(tag_id: ID, user: CurrentUser, session: DBSession):
    """Delete own tag; it is removed from all tasks (DB cascade on task_tags)."""
    tag = await get_own_tag(session, tag_id, user)
    await session.delete(tag)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
