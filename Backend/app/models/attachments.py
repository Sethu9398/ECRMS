
import uuid
from datetime import datetime

from sqlalchemy import (
    Column,
    Uuid,
    String,
    Integer,
    DateTime,
    ForeignKey
)

from app.db.database import Base


class Attachment(Base):

    __tablename__ = "attachments"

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

    change_request_version_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("change_request_versions.id"),
        nullable=True
    )

    uploader_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    original_name = Column(
        String(255),
        nullable=False
    )

    stored_name = Column(
        String(255),
        nullable=False
    )

    content_type = Column(
        String(150),
        nullable=False
    )

    file_size = Column(
        Integer,
        nullable=False
    )

    purpose = Column(
        String(50),
        nullable=False
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
