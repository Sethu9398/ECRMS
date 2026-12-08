import uuid
from sqlalchemy import Column, Uuid, ForeignKey
from app.db.database import Base


class UserRole(Base):
    __tablename__ = "user_roles"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)

    user_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False
    )

    role_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("roles.id"),
        nullable=False
    )