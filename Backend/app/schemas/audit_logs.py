
from uuid import UUID
from datetime import datetime
from pydantic import BaseModel


class AuditLogResponse(BaseModel):
    id: UUID
    actor_id: UUID
    action: str
    entity_type: str
    entity_id: UUID
    details: dict | None = None
    request_id: UUID | None = None
    ip_address: str | None = None
    user_agent: str | None = None
    created_at: datetime

    class Config:
        from_attributes = True
