"""project visibility, tag ownership, lock seeded accounts

Revision ID: c5a8e3f1b7d2
Revises: b9e2c7d4f1a6
Create Date: 2026-12-12 12:00:00.000000

- projects.is_public: private projects are visible only to the owner and to
  users assigned to one of its tasks; existing projects stay public.
- tags.created_by_id: who created a tag (only that user may edit/delete it);
  existing (seeded) tags get NULL = built-in, read-only.
- Seeded users must not have a known password: their password hash is replaced
  with an unusable value and all their tokens are revoked. They stay as
  content authors / assignees but nobody can log in as them.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c5a8e3f1b7d2"
down_revision: str | Sequence[str] | None = "b9e2c7d4f1a6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEMO_DOMAIN = "demo.example.com"
UNUSABLE_PASSWORD = "!"


def upgrade() -> None:
    op.add_column(
        "projects",
        sa.Column("is_public", sa.Boolean(), server_default=sa.true(), nullable=False),
    )
    op.add_column("tags", sa.Column("created_by_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_tags_created_by_id_users",
        "tags",
        "users",
        ["created_by_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_tags_created_by_id"), "tags", ["created_by_id"])

    op.execute(
        sa.text(
            "UPDATE users SET hashed_password = :p, token_version = token_version + 1 "
            "WHERE email LIKE :d"
        ).bindparams(p=UNUSABLE_PASSWORD, d=f"%@{DEMO_DOMAIN}")
    )


def downgrade() -> None:
    # Seeded passwords are intentionally not restored.
    op.drop_index(op.f("ix_tags_created_by_id"), table_name="tags")
    op.drop_constraint("fk_tags_created_by_id_users", "tags", type_="foreignkey")
    op.drop_column("tags", "created_by_id")
    op.drop_column("projects", "is_public")
