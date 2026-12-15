"""Project members and invitations.

Flow: the owner invites a registered user by username -> the invitation shows up
in the user's `/me/invitations` -> the user accepts (becomes a member and can
see / work on the project) or declines (invitation is removed).
"""

from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from db import DBSession, Project, ProjectMember, Task, User, commit_or_409
from dependencies import AUTH_RESPONSES, FORBIDDEN, CurrentUser, forbid
from permissions import ACCEPTED, PENDING, get_visible_project
from schemas import ID, InvitationCreate, InvitationOut, MemberOut, UserOut

router = APIRouter(tags=["members & invitations"], responses=AUTH_RESPONSES)

PROJECT_NOT_FOUND = {404: {"description": "Project not found (or you are not a member)"}}
INVITE_NOT_FOUND = {404: {"description": "Invitation not found"}}
OWNER_ONLY = {**FORBIDDEN, **PROJECT_NOT_FOUND}


async def get_owned_project(session: AsyncSession, project_id: int, user: User) -> Project:
    project = await get_visible_project(session, project_id, user)
    if project.owner_id != user.id:
        raise forbid("Only the project owner can manage members")
    return project


async def unassign_tasks(session: AsyncSession, project_id: int, user_id: int) -> None:
    await session.execute(
        update(Task)
        .where(Task.project_id == project_id, Task.assignee_id == user_id)
        .values(assignee_id=None)
    )


# ---- project side ----------------------------------------------------------
@router.get(
    "/projects/{project_id}/members",
    response_model=list[MemberOut],
    responses=PROJECT_NOT_FOUND,
)
async def list_members(project_id: ID, user: CurrentUser, session: DBSession):
    """Owner first, then accepted members (oldest first). Visible to participants."""
    project = await get_visible_project(session, project_id, user)
    owner = await session.get(User, project.owner_id)
    rows = (
        await session.scalars(
            select(ProjectMember)
            .where(
                ProjectMember.project_id == project_id,
                ProjectMember.status == ACCEPTED,
            )
            .order_by(ProjectMember.responded_at, ProjectMember.id)
        )
    ).all()
    return [
        MemberOut(
            user=UserOut.model_validate(owner),
            role="owner",
            joined_at=project.created_at,
        ),
        *(
            MemberOut(
                user=UserOut.model_validate(m.user),
                role="member",
                joined_at=m.responded_at or m.created_at,
            )
            for m in rows
        ),
    ]


@router.delete(
    "/projects/{project_id}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={**OWNER_ONLY, 400: {"description": "The owner cannot be removed"}},
)
async def remove_member(
    project_id: ID, user_id: ID, user: CurrentUser, session: DBSession
):
    """Owner removes a member, or a member leaves (`user_id` = own id).

    Tasks of that user in this project become unassigned.
    """
    project = await get_visible_project(session, project_id, user)
    if user_id == project.owner_id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "The owner cannot leave the project (delete it or transfer ownership)",
        )
    if user.id not in (project.owner_id, user_id):
        raise forbid("Only the project owner can remove other members")
    membership = await session.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == user_id,
            ProjectMember.status == ACCEPTED,
        )
    )
    if membership is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"User {user_id} is not a member"
        )
    await unassign_tasks(session, project_id, user_id)
    await session.delete(membership)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/projects/{project_id}/invitations",
    response_model=list[InvitationOut],
    responses=OWNER_ONLY,
)
async def list_project_invitations(
    project_id: ID, user: CurrentUser, session: DBSession
):
    """Pending invitations of the project (owner only)."""
    await get_owned_project(session, project_id, user)
    return (
        await session.scalars(
            select(ProjectMember)
            .where(
                ProjectMember.project_id == project_id,
                ProjectMember.status == PENDING,
            )
            .order_by(ProjectMember.created_at.desc(), ProjectMember.id.desc())
        )
    ).all()


@router.post(
    "/projects/{project_id}/invitations",
    response_model=InvitationOut,
    status_code=status.HTTP_201_CREATED,
    responses={
        **OWNER_ONLY,
        409: {"description": "User is already a member or invited"},
        422: {"description": "User not found / inviting yourself"},
    },
)
async def invite_user(
    project_id: ID, payload: InvitationCreate, user: CurrentUser, session: DBSession
):
    """Invite a registered user (by username) to the project (owner only)."""
    project = await get_owned_project(session, project_id, user)
    invitee = await session.scalar(select(User).where(User.username == payload.username))
    if invitee is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"User '{payload.username}' does not exist",
        )
    if invitee.id == project.owner_id:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "You cannot invite yourself"
        )
    existing = await session.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project_id,
            ProjectMember.user_id == invitee.id,
        )
    )
    if existing is not None:
        detail = (
            "User is already a member"
            if existing.status == ACCEPTED
            else "User is already invited"
        )
        raise HTTPException(status.HTTP_409_CONFLICT, detail)
    invitation = ProjectMember(
        project_id=project_id,
        user_id=invitee.id,
        invited_by_id=user.id,
        status=PENDING,
    )
    session.add(invitation)
    await commit_or_409(session, "User is already invited")
    await session.refresh(invitation)
    return invitation


@router.delete(
    "/projects/{project_id}/invitations/{invitation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={**OWNER_ONLY, **INVITE_NOT_FOUND},
)
async def cancel_invitation(
    project_id: ID, invitation_id: ID, user: CurrentUser, session: DBSession
):
    """Withdraw a pending invitation (owner only)."""
    await get_owned_project(session, project_id, user)
    invitation = await session.scalar(
        select(ProjectMember).where(
            ProjectMember.id == invitation_id,
            ProjectMember.project_id == project_id,
            ProjectMember.status == PENDING,
        )
    )
    if invitation is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"Invitation {invitation_id} not found"
        )
    await session.delete(invitation)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---- invited user side -----------------------------------------------------
async def get_my_invitation(
    session: AsyncSession, invitation_id: int, user: User
) -> ProjectMember:
    invitation = await session.scalar(
        select(ProjectMember).where(
            ProjectMember.id == invitation_id,
            ProjectMember.user_id == user.id,
            ProjectMember.status == PENDING,
        )
    )
    if invitation is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"Invitation {invitation_id} not found"
        )
    return invitation


@router.get("/me/invitations", response_model=list[InvitationOut])
async def my_invitations(user: CurrentUser, session: DBSession):
    """Invitations waiting for my answer (newest first)."""
    return (
        await session.scalars(
            select(ProjectMember)
            .where(ProjectMember.user_id == user.id, ProjectMember.status == PENDING)
            .order_by(ProjectMember.created_at.desc(), ProjectMember.id.desc())
        )
    ).all()


@router.post(
    "/me/invitations/{invitation_id}/accept",
    response_model=InvitationOut,
    responses=INVITE_NOT_FOUND,
)
async def accept_invitation(invitation_id: ID, user: CurrentUser, session: DBSession):
    """Join the project: it appears in my project list and I can work on its tasks."""
    invitation = await get_my_invitation(session, invitation_id, user)
    invitation.status = ACCEPTED
    invitation.responded_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(invitation)
    return invitation


@router.post(
    "/me/invitations/{invitation_id}/decline",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=INVITE_NOT_FOUND,
)
async def decline_invitation(invitation_id: ID, user: CurrentUser, session: DBSession):
    """Decline: the invitation is removed (the owner may invite again later)."""
    invitation = await get_my_invitation(session, invitation_id, user)
    await session.delete(invitation)
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
