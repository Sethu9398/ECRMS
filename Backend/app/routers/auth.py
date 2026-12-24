from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    UploadFile,
    status,
    Response,
    Request,
)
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
    UserRoleUpdate,
    UserRoleModify,
    AdminUserListResponse,
)
from app.core.security import REFRESH_TOKEN_EXPIRE_DAYS, hash_password
from app.schemas.auth import TokenResponse, RefreshTokenRequest,UserNameUpdate
from app.core.dependencies import get_current_user
from app.core.security import (
    verify_password,
    create_access_token,
    create_refresh_token,
    verify_refresh_token,
    hash_refresh_token,
)
from app.core.permissions import require_roles
from app.services.profile_image import (
    upload_profile_image,
    delete_profile_image,
)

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

    refresh_token = create_refresh_token(str(user.id))

    # Create session record
    new_session = UserSession(
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(refresh_token),
        expires_at=datetime.utcnow() + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    )

    # Create session record
    new_session = UserSession(
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(refresh_token),
        expires_at=datetime.utcnow() + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
    )
    try:
        db.add(new_session)

        db.flush()

        # Create access token with session ID
        access_token = create_access_token(str(user.id), str(new_session.id))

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
    new_access_token = create_access_token(str(user.id), str(user_session.id))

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
def get_logged_in_user(
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):

    roles = (
        db.query(Role.name)
        .join(UserRole, UserRole.role_id == Role.id)
        .filter(UserRole.user_id == current_user.id)
        .all()
    )

    role_list = [role[0] for role in roles]
    return {
        "id": str(current_user.id),
        "name": current_user.name,
        "email": current_user.email,
        "profile_image": current_user.profile_image,
        "is_active": current_user.is_active,
        "roles": role_list
    }


@router.put("/profile-image")
async def update_profile_image(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await upload_profile_image(file, str(current_user.id))

    current_user.profile_image = result["secure_url"]

    db.commit()
    db.refresh(current_user)

    return {
        "message": "Profile image updated successfully",
        "profile_image": current_user.profile_image,
    }


@router.delete("/profile-image")
def remove_profile_image(
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    if not current_user.profile_image:
        raise HTTPException(status_code=404, detail="Profile image not found")

    public_id = str(current_user.id)

    delete_profile_image(public_id)

    current_user.profile_image = None

    db.commit()

    return {"message": "Profile image deleted successfully"}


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


@router.get("/admin/users", response_model=list[AdminUserListResponse])
def get_all_users(
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.created_at.desc()).all()

    response = []

    for user in users:
        user_roles = (
            db.query(Role)
            .join(UserRole, UserRole.role_id == Role.id)
            .filter(UserRole.user_id == user.id)
            .all()
        )

        response.append(
            AdminUserListResponse(
                id=user.id,
                name=user.name,
                email=user.email,
                profile_image=user.profile_image,
                is_active=user.is_active,
                roles=[role.code for role in user_roles],
            )
        )

    return response


@router.get("/admin/users/{user_id}/roles")
def get_user_roles(
    user_id: UUID,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user_roles = (
        db.query(Role)
        .join(UserRole, UserRole.role_id == Role.id)
        .filter(UserRole.user_id == user_id)
        .all()
    )

    return {
        "user_id": str(user.id),
        "name": user.name,
        "email": user.email,
        "roles": [
            {
                "role_id": str(role.id),
                "code": role.code,
                "name": role.name,
            }
            for role in user_roles
        ],
    }


@router.post("/admin/users/{user_id}/roles/add")
def add_user_roles(
    user_id: UUID,
    payload: UserRoleModify,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if not payload.add_role_ids:
        raise HTTPException(status_code=400, detail="No roles provided to add")

    if len(payload.add_role_ids) != len(set(payload.add_role_ids)):
        raise HTTPException(status_code=400, detail="Duplicate role IDs provided")

    roles = db.query(Role).filter(Role.id.in_(payload.add_role_ids)).all()

    if len(roles) != len(payload.add_role_ids):
        raise HTTPException(status_code=404, detail="One or more roles not found")

    if any(role.code == "ADMIN" for role in roles):
        raise HTTPException(
            status_code=403,
            detail="Admin role cannot be assigned through this API",
        )

    existing_role_ids = {
        row.role_id
        for row in db.query(UserRole).filter(UserRole.user_id == user_id).all()
    }

    for role in roles:
        if role.id not in existing_role_ids:
            db.add(UserRole(user_id=user_id, role_id=role.id))

    revoke_user_sessions(db, user.id)
    db.commit()

    return {
        "message": "User roles added successfully",
        "user_id": str(user.id),
        "added_roles": [role.code for role in roles],
    }


@router.post("/admin/users/{user_id}/roles/remove")
def remove_user_roles(
    user_id: UUID,
    payload: UserRoleModify,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if not payload.remove_role_ids:
        raise HTTPException(status_code=400, detail="No roles provided to remove")

    if len(payload.remove_role_ids) != len(set(payload.remove_role_ids)):
        raise HTTPException(status_code=400, detail="Duplicate role IDs provided")

    roles = db.query(Role).filter(Role.id.in_(payload.remove_role_ids)).all()

    if len(roles) != len(payload.remove_role_ids):
        raise HTTPException(status_code=404, detail="One or more roles not found")

    if any(role.code == "ADMIN" for role in roles):
        raise HTTPException(
            status_code=403,
            detail="Admin role cannot be removed through this API",
        )

    existing_assignments = db.query(UserRole).filter(UserRole.user_id == user_id).all()

    existing_role_ids = {row.role_id for row in existing_assignments}

    roles_to_remove = [role for role in roles if role.id in existing_role_ids]

    if len(existing_assignments) - len(roles_to_remove) < 1:
        raise HTTPException(
            status_code=400,
            detail="User must have at least one role",
        )

    for role in roles_to_remove:
        db.query(UserRole).filter(
            UserRole.user_id == user_id,
            UserRole.role_id == role.id,
        ).delete(synchronize_session=False)

    revoke_user_sessions(db, user.id)

    db.commit()

    return {
        "message": "User roles removed successfully",
        "user_id": str(user.id),
        "removed_roles": [role.code for role in roles_to_remove],
    }


@router.put("/admin/users/{user_id}/roles")
def replace_user_roles(
    user_id: UUID,
    payload: UserRoleUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if len(payload.role_ids) != len(set(payload.role_ids)):
        raise HTTPException(status_code=400, detail="Duplicate role IDs provided")

    roles = db.query(Role).filter(Role.id.in_(payload.role_ids)).all()

    if len(roles) != len(payload.role_ids):
        raise HTTPException(status_code=404, detail="One or more roles not found")

    if any(role.code == "ADMIN" for role in roles):
        raise HTTPException(
            status_code=403,
            detail="Admin role cannot be assigned through this API",
        )

    try:
        db.query(UserRole).filter(UserRole.user_id == user_id).delete(
            synchronize_session=False
        )

        for role in roles:
            db.add(UserRole(user_id=user_id, role_id=role.id))

        revoke_user_sessions(db, user.id)

        db.commit()

    except Exception:
        db.rollback()
        raise

    return {
        "message": "User roles replaced successfully",
        "user_id": str(user.id),
        "roles": [role.code for role in roles],
    }


def revoke_user_sessions(db: Session, user_id: UUID):
    sessions = (
        db.query(UserSession)
        .filter(UserSession.user_id == user_id, UserSession.is_revoked == False)
        .all()
    )

    for session in sessions:
        session.is_revoked = True
        session.revoked_at = datetime.utcnow()


@router.patch("/profile")
def update_username(
    payload: UserNameUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    new_name = payload.name.strip()

    if len(new_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Username must contain at least 2 characters",
        )

    current_user.name = new_name

    db.commit()
    db.refresh(current_user)

    return {
        "message": "Username updated successfully",
        "user_id": str(current_user.id),
        "name": current_user.name,
        "email": current_user.email,
    }
