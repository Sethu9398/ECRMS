
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class UserRegister(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    role_id: UUID


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)


class UserResponse(BaseModel):
    id: UUID
    name: str
    email: EmailStr
    profile_image: str | None = None
    is_active: bool

    class Config:
        from_attributes = True


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class AdminUserCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    role_id: UUID

class UserStatusUpdate(BaseModel):
    is_active: bool


class UserRoleUpdate(BaseModel):
    role_ids: list[UUID] = Field(..., min_length=1)


class UserRoleModify(BaseModel):
    add_role_ids: list[UUID] = Field(default_factory=list)
    remove_role_ids: list[UUID] = Field(default_factory=list)

class AdminUserListResponse(UserResponse):
    roles: list[str] = []

class UserNameUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=150)
