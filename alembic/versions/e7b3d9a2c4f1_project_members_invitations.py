"""project members & invitations, remove public projects

Revision ID: e7b3d9a2c4f1
Revises: c5a8e3f1b7d2
Create Date: 2026-12-15 12:00:00.000000

- New table project_members (invitation = row with status 'pending',
  membership = status 'accepted').
- Everything becomes private: projects.is_public is dropped. A project is
  visible only to its owner and accepted members.
- Users that were assigned to tasks of someone else's project become accepted
  members of that project, so existing assignments stay valid.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "e7b3d9a2c4f1"
down_revision: str | Sequence[str] | None = "c5a8e3f1b7d2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "project_members",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("project_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("invited_by_id", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted')", name="ck_project_members_status"
        ),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["invited_by_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("project_id", "user_id", name="uq_project_members"),
    )
    op.create_index(
        op.f("ix_project_members_project_id"), "project_members", ["project_id"]
    )
    op.create_index(op.f("ix_project_members_user_id"), "project_members", ["user_id"])

    op.execute(
        sa.text(
            "INSERT INTO project_members "
            "(project_id, user_id, invited_by_id, status, responded_at) "
            "SELECT DISTINCT t.project_id, t.assignee_id, p.owner_id, 'accepted', now() "
            "FROM tasks t JOIN projects p ON p.id = t.project_id "
            "WHERE t.assignee_id IS NOT NULL AND t.assignee_id <> p.owner_id"
        )
    )
    op.drop_column("projects", "is_public")


def downgrade() -> None:
    op.add_column(
        "projects",
        sa.Column("is_public", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.drop_index(op.f("ix_project_members_user_id"), table_name="project_members")
    op.drop_index(op.f("ix_project_members_project_id"), table_name="project_members")
    op.drop_table("project_members")
