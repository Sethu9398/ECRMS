from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from sqlalchemy.orm import Session
from datetime import datetime, timedelta, timezone
from app.models.user_sessions import UserSession
from app.db.session import get_db
from app.models.users import User
from app.models.roles import Role
from app.models.user_roles import UserRole
from app.schemas.auth import (
    UserLogin,
    UserRegister,
    UserResponse,
    AdminUserCreate,
    UserStatusUpdate,
)
from app.core.security import REFRESH_TOKEN_EXPIRE_DAYS, hash_password
from app.schemas.auth import TokenResponse, RefreshTokenRequest
from app.core.dependencies import get_current_user
from app.core.security import (
    verify_password,
    create_access_token,
    create_refresh_token,
    verify_refresh_token,
    hash_refresh_token,
)
from app.core.permissions import require_roles

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED
)
def register_user(payload: UserRegister, db: Session = Depends(get_db)):
    # Check whether email already exists
    existing_user = (
        db.query(User).filter(User.email == str(payload.email).lower()).first()
    )

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Email already registered"
        )

    # Check whether selected role exists
    role = db.query(Role).filter(Role.id == payload.role_id).first()

    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Selected role not found"
        )

    # Public registration can select Developer role only
    if role.code != "DEVELOPER":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This role cannot be assigned during public registration",
        )

    try:
        # Create user
        new_user = User(
            name=payload.name,
            email=str(payload.email).lower(),
            password_hash=hash_password(payload.password),
        )

        db.add(new_user)
        db.flush()

        # Assign selected role
        user_role = UserRole(user_id=new_user.id, role_id=role.id)

        db.add(user_role)
        db.commit()
        db.refresh(new_user)

        return new_user

    except Exception:
        db.rollback()
        raise


@router.post("/login")
def login_user(payload: UserLogin, response: Response, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == str(payload.email).lower()).first()

    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if not user.is_active:
        raise HTTPException(status_code=403, detail="User account is inactive")

    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    access_token = create_access_token(str(user.id))
    refresh_token = create_refresh_token(str(user.id))

    # Create session record
    new_session = UserSession(
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(refresh_token),
        expires_at=datetime.utcnow() + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    )

    try:
        db.add(new_session)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Unable to create login session")

    # Store tokens in HttpOnly cookies
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=30 * 60,
        path="/",
    )

    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=7 * 24 * 60 * 60,
        path="/auth",
    )

    return {
        "message": "Login successful",
        "user_id": str(user.id),
        "name": user.name,
        "email": user.email,
    }


@router.post("/refresh")
def refresh_access_token(
    request: Request, response: Response, db: Session = Depends(get_db)
):
    refresh_token = request.cookies.get("refresh_token")

    if not refresh_token:
        raise HTTPException(status_code=401, detail="Refresh token not found")

    # Verify JWT refresh token
    payload = verify_refresh_token(refresh_token)

    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")

    user_id = payload.get("sub")

    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid refresh token payload")

    # Find matching active database session
    token_hash = hash_refresh_token(refresh_token)

    user_session = (
        db.query(UserSession)
        .filter(
            UserSession.user_id == user_id,
            UserSession.refresh_token_hash == token_hash,
            UserSession.is_revoked == False,
            UserSession.expires_at > datetime.utcnow(),
        )
        .first()
    )

    if not user_session:
        raise HTTPException(
            status_code=401, detail="Session expired or revoked. Please login again."
        )

    # Verify user
    user = db.query(User).filter(User.id == user_session.user_id).first()

    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive")

    # Generate new access token
    new_access_token = create_access_token(str(user.id))

    response.set_cookie(
        key="access_token",
        value=new_access_token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=30 * 60,
        path="/",
    )

    return {"message": "Access token refreshed successfully"}


@router.post("/logout")
def logout_user(request: Request, response: Response, db: Session = Depends(get_db)):
    # Read refresh token from cookie
    refresh_token = request.cookies.get("refresh_token")

    if refresh_token:
        # Generate token hash
        token_hash = hash_refresh_token(refresh_token)

        # Find active session
        user_session = (
            db.query(UserSession)
            .filter(
                UserSession.refresh_token_hash == token_hash,
                UserSession.is_revoked == False,
            )
            .first()
        )

        # Revoke session
        if user_session:
            user_session.is_revoked = True
            user_session.revoked_at = datetime.utcnow()

            db.commit()

    # Clear access token cookie
    response.delete_cookie(
        key="access_token", path="/", httponly=True, secure=False, samesite="lax"
    )

    # Clear refresh token cookie
    response.delete_cookie(
        key="refresh_token", path="/auth", httponly=True, secure=False, samesite="lax"
    )

    return {"message": "Logout successful"}


@router.get("/me")
def get_logged_in_user(current_user: User = Depends(get_current_user)):
    return {
        "id": str(current_user.id),
        "name": current_user.name,
        "email": current_user.email,
        "is_active": current_user.is_active,
    }


@router.get("/admin-test")
def admin_test(current_user: User = Depends(require_roles("ADMIN"))):
    return {
        "message": "Admin access granted",
        "user": current_user.name,
        "role": "ADMIN",
    }


@router.post("/admin/create-user", status_code=status.HTTP_201_CREATED)
def admin_create_user(
    payload: AdminUserCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    # Check duplicate email
    existing_user = (
        db.query(User).filter(User.email == str(payload.email).lower()).first()
    )

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Email already registered"
        )

    # Check selected role
    role = db.query(Role).filter(Role.id == payload.role_id).first()

    if not role:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Selected role not found"
        )

    # Admin cannot create another Admin through this API
    if role.code == "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin role cannot be assigned through this API",
        )

    try:
        new_user = User(
            name=payload.name,
            email=str(payload.email).lower(),
            password_hash=hash_password(payload.password),
        )

        db.add(new_user)
        db.flush()

        user_role = UserRole(user_id=new_user.id, role_id=role.id)

        db.add(user_role)
        db.commit()
        db.refresh(new_user)

        return {
            "message": "User created successfully",
            "id": str(new_user.id),
            "name": new_user.name,
            "email": new_user.email,
            "role": role.code,
            "is_active": new_user.is_active,
        }

    except Exception:
        db.rollback()
        raise


@router.patch("/admin/users/{user_id}/status")
def update_user_status(
    user_id: UUID,
    payload: UserStatusUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user.id == current_user.id and payload.is_active is False:
        raise HTTPException(
            status_code=400, detail="Admin cannot deactivate their own account"
        )

    user.is_active = payload.is_active

    if not payload.is_active:
        sessions = (
            db.query(UserSession)
            .filter(UserSession.user_id == user.id, UserSession.is_revoked == False)
            .all()
        )

        for session in sessions:
            session.is_revoked = True
            session.revoked_at = datetime.utcnow()

    db.commit()
    db.refresh(user)

    return {
        "message": "User status updated successfully",
        "user_id": str(user.id),
        "name": user.name,
        "email": user.email,
        "is_active": user.is_active,
    }
