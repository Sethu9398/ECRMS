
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

class ReviewCreate(BaseModel):
    type: str = Field(..., min_length=1, max_length=50)
    decision: str = Field(..., min_length=1, max_length=50)
    comment: str | None = None
    secrets: bool | None = None
    dependencies: bool | None = None
    data_exposure: bool | None = None


class ChangeRequestUpdate(BaseModel):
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

class ApprovalCreate(BaseModel):
    decision: str = Field(..., min_length=1, max_length=50)
    comment: str | None = None
