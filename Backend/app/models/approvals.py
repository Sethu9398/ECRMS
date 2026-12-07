
import uuid
from datetime import datetime

from sqlalchemy import (
    Column,
    Uuid,
    Integer,
    String,
    Text,
    DateTime,
    ForeignKey
)

from app.db.database import Base


class Approval(Base):

    __tablename__ = "approvals"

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

    approver_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    approval_round = Column(
        Integer,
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

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False
    )
