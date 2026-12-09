
from uuid import UUID
from pydantic import BaseModel, Field


class ChangeRequestCreate(BaseModel):
    project_id: UUID

    title: str = Field(..., min_length=3, max_length=255)
    description: str
    justification: str
    implementation_details: str
    rollback_plan: str

    change_type: str = Field(..., max_length=100)
    environment: str = Field(..., max_length=100)
    risk_level: str = Field(..., max_length=50)

    security_review_required: bool = False
    required_approvals: int = Field(..., ge=1)
