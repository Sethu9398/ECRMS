
import uuid
from datetime import datetime

from sqlalchemy import Column, Uuid, DateTime, ForeignKey

from app.db.database import Base


class ProjectMember(Base):

    __tablename__ = "project_members"

    id = Column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    project_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id"),
        nullable=False
    )

    user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    assigned_by = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
