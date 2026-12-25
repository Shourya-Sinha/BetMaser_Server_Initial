"""Add model-backed answers to saved web searches.

Revision ID: 0003_answer_fields
Revises: 0002_search_results
Create Date: 2026-12-25
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0003_answer_fields"
down_revision: Union[str, None] = "0002_search_results"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("search_queries") as batch_op:
        batch_op.add_column(sa.Column("answer_content", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("answer_provider", sa.String(length=100), nullable=True))
        batch_op.add_column(sa.Column("answer_model", sa.String(length=100), nullable=True))
        batch_op.add_column(sa.Column("answer_input_tokens", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("answer_output_tokens", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("answer_error", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("answer_created_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("search_queries") as batch_op:
        batch_op.drop_column("answer_created_at")
        batch_op.drop_column("answer_error")
        batch_op.drop_column("answer_output_tokens")
        batch_op.drop_column("answer_input_tokens")
        batch_op.drop_column("answer_model")
        batch_op.drop_column("answer_provider")
        batch_op.drop_column("answer_content")
