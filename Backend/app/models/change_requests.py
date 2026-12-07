
import uuid
from datetime import datetime

from sqlalchemy import (
    Column,
    Uuid,
    String,
    Text,
    Integer,
    Boolean,
    DateTime,
    ForeignKey
)

from app.db.database import Base


class ChangeRequest(Base):

    __tablename__ = "change_requests"

    id = Column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    title = Column(
        String(255),
        nullable=False
    )

    status = Column(
        String(50),
        nullable=False
    )

    version = Column(
        Integer,
        nullable=False
    )

    description = Column(
        Text,
        nullable=False
    )

    justification = Column(
        Text,
        nullable=False
    )

    implementation_details = Column(
        Text,
        nullable=False
    )

    rollback_plan = Column(
        Text,
        nullable=False
    )

    change_type = Column(
        String(100),
        nullable=False
    )

    environment = Column(
        String(100),
        nullable=False
    )

    risk_level = Column(
        String(50),
        nullable=False
    )

    requested_date = Column(
        DateTime,
        nullable=False
    )

    security_review_required = Column(
        Boolean,
        default=False,
        nullable=False
    )

    required_approvals = Column(
        Integer,
        nullable=False
    )

    project_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id"),
        nullable=False
    )

    owner_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    reviewer_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=True
    )

    cloned_from_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("change_requests.id"),
        nullable=True
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
