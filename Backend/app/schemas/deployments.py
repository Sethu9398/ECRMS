from uuid import UUID
from datetime import datetime
from pydantic import BaseModel, Field


class DeploymentCreate(BaseModel):
    change_request_id: UUID
    environment: str = Field(..., min_length=1, max_length=100)
    start_at: datetime
    notes: str | None = None


class DeploymentRollback(BaseModel):
    rollback_reason: str = Field(..., min_length=3)

class DeploymentLogCreate(BaseModel):
    step: str = Field(..., min_length=1, max_length=255)
    message: str = Field(..., min_length=1)

class DeploymentFailure(BaseModel):
    failure_reason: str = Field(..., min_length=1)
    incident_ref: str | None = None