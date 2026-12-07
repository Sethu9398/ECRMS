import uuid

from sqlalchemy import Column, Integer, String, Uuid

from app.db.database import Base


class Role(Base):

    __tablename__ = "roles"

    id = Column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4
    )

    code = Column(
        String(50),
        nullable=False,
        unique=True
    )

    name = Column(
        String(100),
        nullable=False
    )
