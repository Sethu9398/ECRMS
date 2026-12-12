from uuid import UUID
from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=200)

    developer_ids: list[UUID] = Field(..., min_length=1)

    reviewer_id: UUID
    approver_id: UUID
    release_manager_id: UUID


class ProjectDetailsResponse(BaseModel):
    id: UUID
    name: str
    is_active: bool
    reviewer_id: UUID | None = None
    approver_id: UUID | None = None
    release_manager_id: UUID | None = None

    developer_ids: list[UUID] = []

    class Config:
        from_attributes = True


class ProjectUpdate(BaseModel):
    name: str = Field(..., min_length=3, max_length=200)

    developer_ids: list[UUID] = Field(..., min_length=1)

    reviewer_id: UUID
    approver_id: UUID
    release_manager_id: UUID