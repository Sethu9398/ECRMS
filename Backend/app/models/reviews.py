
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


class Review(Base):

    __tablename__ = "reviews"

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

    reviewer_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    type = Column(
        String(50),
        nullable=False
    )

    decision = Column(
        String(50),
        nullable=False
    )

    comment = Column(
        Text,
        nullable=True
    )

    secrets = Column(
        Boolean,
        nullable=True
    )

    dependencies = Column(
        Boolean,
        nullable=True
    )

    data_exposure = Column(
        Boolean,
        nullable=True
    )

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
