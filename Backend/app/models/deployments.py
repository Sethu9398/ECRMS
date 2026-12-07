
import uuid
from datetime import datetime

from sqlalchemy import (
    Column,
    Uuid,
    String,
    Text,
    Boolean,
    DateTime,
    ForeignKey
)

from app.db.database import Base


class Deployment(Base):

    __tablename__ = "deployments"

    id = Column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    change_request_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("change_requests.id"),
        nullable=False
    )

    project_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id"),
        nullable=False
    )

    deployer_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    environment = Column(
        String(100),
        nullable=False
    )

    status = Column(
        String(50),
        nullable=False
    )

    start_at = Column(
        DateTime,
        nullable=False
    )

    end_at = Column(
        DateTime,
        nullable=True
    )

    notes = Column(
        Text,
        nullable=True
    )

    executed_steps = Column(
        Text,
        nullable=True
    )

    failure_reason = Column(
        Text,
        nullable=True
    )

    incident_ref = Column(
        String(255),
        nullable=True
    )

    rolled_back = Column(
        Boolean,
        default=False,
        nullable=False
    )

    rollback_reason = Column(
        Text,
        nullable=True
    )
