
import uuid
from datetime import datetime

from sqlalchemy import (
    Column,
    Uuid,
    String,
    Text,
    DateTime,
    ForeignKey
)

from app.db.database import Base


class DeploymentLog(Base):

    __tablename__ = "deployment_logs"

    id = Column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    deployment_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("deployments.id"),
        nullable=False
    )

    actor_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    step = Column(
        String(255),
        nullable=False
    )

    message = Column(
        Text,
        nullable=False
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
