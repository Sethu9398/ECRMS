
import uuid
from datetime import datetime

from sqlalchemy import (
    Column,
    Uuid,
    String,
    DateTime,
    ForeignKey,
    JSON
)

from app.db.database import Base


class AuditLog(Base):

    __tablename__ = "audit_logs"

    id = Column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    actor_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    action = Column(
        String(100),
        nullable=False
    )

    entity_type = Column(
        String(100),
        nullable=False
    )

    entity_id = Column(
        Uuid(as_uuid=True),
        nullable=False
    )

    details = Column(
        JSON,
        nullable=True
    )

    request_id = Column(
        Uuid(as_uuid=True),
        nullable=True
    )

    ip_address = Column(
        String(45),
        nullable=True
    )

    user_agent = Column(
        String(500),
        nullable=True
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
