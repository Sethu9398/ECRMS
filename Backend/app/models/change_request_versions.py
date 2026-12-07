
import uuid
from datetime import datetime

from sqlalchemy import Column, Uuid, Integer, Text, DateTime, ForeignKey

from app.db.database import Base


class ChangeRequestVersion(Base):

    __tablename__ = "change_request_versions"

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

    version_number = Column(
        Integer,
        nullable=False
    )

    changed_by = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    change_reason = Column(
        Text,
        nullable=False
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
