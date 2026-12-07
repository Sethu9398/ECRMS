
import uuid
from datetime import datetime

from sqlalchemy import Column, Uuid, String, Boolean, DateTime, ForeignKey

from app.db.database import Base


class Project(Base):

    __tablename__ = "projects"

    id = Column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    name = Column(
        String(200),
        nullable=False
    )

    is_active = Column(
        Boolean,
        default=True,
        nullable=False
    )

    created_by = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    reviewer_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=True
    )

    approver_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=True
    )

    release_manager_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=True
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
