import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import MagicMock, patch, AsyncMock

import pytest
from fastapi.testclient import TestClient

# Add Backend directory to Python path.
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.main import app
from app.db.session import get_db
from app.core.dependencies import get_current_user
from app.routers import auth as auth_router
from app.models.users import User
from app.models.roles import Role
from app.models.user_roles import UserRole
from app.models.user_sessions import UserSession


# ============================================================
# Mock query and database helpers
# ============================================================

def make_query(first=None, all_results=None):
    query = MagicMock()
    query.filter.return_value = query
    query.join.return_value = query
    query.order_by.return_value = query
    query.delete.return_value = 1
    query.first.return_value = first
    query.all.return_value = [] if all_results is None else all_results
    return query


def make_user(
    name="Test User",
    email="test@example.com",
    is_active=True,
    profile_image=None,
):
    user = MagicMock(spec=[
        "id", "name", "email", "password_hash", "profile_image",
        "is_active", "created_at"
    ])
    user.id = uuid.uuid4()
    user.name = name
    user.email = email
    user.password_hash = "hashed_password"
    user.profile_image = profile_image
    user.is_active = is_active
    user.created_at = datetime.utcnow()
    return user


def make_role(code="DEVELOPER"):
    role = MagicMock(spec=["id", "code", "name"])
    role.id = uuid.uuid4()
    role.code = code
    role.name = code.title()
    return role


def make_session(user_id=None, revoked=False, expires_at=None):
    session = MagicMock()
    session.id = uuid.uuid4()
    session.user_id = user_id or uuid.uuid4()
    session.refresh_token_hash = "hashed_refresh_token"
    session.is_revoked = revoked
    session.revoked_at = None
    session.expires_at = expires_at or datetime.utcnow() + timedelta(days=3)
    return session


# ============================================================
# Fixtures
# ============================================================

@pytest.fixture
def db():
    return MagicMock()


@pytest.fixture
def current_user():
    return make_user(
        name="Admin User",
        email="admin@example.com",
        is_active=True,
    )


@pytest.fixture(autouse=True)
def override_dependencies(db, current_user):
    original_overrides = app.dependency_overrides.copy()

    def override_get_db():
        yield db

    def override_current_user():
        return current_user

    def override_admin():
        return current_user

    def override_role_dependencies(dependant):
        for dependency in dependant.dependencies:
            dependency_call = dependency.call
            if (
                callable(dependency_call)
                and getattr(dependency_call, "__name__", "") == "role_checker"
            ):
                app.dependency_overrides[dependency_call] = override_admin
            override_role_dependencies(dependency)

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_current_user

    for route in auth_router.router.routes:
        dependant = getattr(route, "dependant", None)
        if dependant:
            override_role_dependencies(dependant)

    yield

    app.dependency_overrides.clear()
    app.dependency_overrides.update(original_overrides)


@pytest.fixture
def client():
    # Return HTTP 500 responses for unexpected exceptions so failure-path
    # endpoints can be asserted without TestClient re-raising server errors.
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


# ============================================================
# Payload helpers
# ============================================================

def register_payload(role_id):
    return {
        "name": "Test Developer",
        "email": "developer@example.com",
        "password": "password123",
        "role_id": str(role_id),
    }


def admin_create_payload(role_id):
    return {
        "name": "New Developer",
        "email": "newdeveloper@example.com",
        "password": "password123",
        "role_id": str(role_id),
    }


# ============================================================
# Registration API
# ============================================================

class TestRegistration:

    def test_register_duplicate_email(self, client, db):
        db.query.return_value = make_query(first=make_user())

        response = client.post(
            "/auth/register",
            json=register_payload(uuid.uuid4()),
        )

        assert response.status_code == 409
        assert response.json()["detail"] == "Email already registered"

    def test_register_role_not_found(self, client, db):
        db.query.side_effect = [
            make_query(first=None),
            make_query(first=None),
        ]

        response = client.post(
            "/auth/register",
            json=register_payload(uuid.uuid4()),
        )

        assert response.status_code == 404
        assert response.json()["detail"] == "Selected role not found"

    def test_register_non_developer_role_forbidden(self, client, db):
        role = make_role("ADMIN")
        db.query.side_effect = [
            make_query(first=None),
            make_query(first=role),
        ]

        response = client.post(
            "/auth/register",
            json=register_payload(role.id),
        )

        assert response.status_code == 403

    def test_register_success(self, client, db):
        role = make_role("DEVELOPER")
        db.query.side_effect = [
            make_query(first=None),
            make_query(first=role),
        ]

        # SQLAlchemy column defaults are normally applied by the database.
        # Our mocked DB must populate the response fields before serialization.
        def populate_inserted_user_defaults():
            inserted_user = db.add.call_args.args[0]
            inserted_user.id = uuid.uuid4()
            inserted_user.is_active = True

        db.flush.side_effect = populate_inserted_user_defaults

        with patch.object(auth_router, "hash_password", return_value="hashed"):
            response = client.post(
                "/auth/register",
                json=register_payload(role.id),
            )

        assert response.status_code == 201
        assert response.json()["id"] is not None
        assert response.json()["is_active"] is True
        db.add.assert_called()
        db.flush.assert_called_once()
        db.commit.assert_called_once()
        db.refresh.assert_called_once()

    def test_register_database_error_rolls_back(self, client, db):
        role = make_role("DEVELOPER")
        db.query.side_effect = [
            make_query(first=None),
            make_query(first=role),
        ]
        db.commit.side_effect = Exception("database error")

        with patch.object(auth_router, "hash_password", return_value="hashed"):
            response = client.post(
                "/auth/register",
                json=register_payload(role.id),
            )

        assert response.status_code == 500
        db.rollback.assert_called_once()

    def test_register_invalid_payload(self, client):
        response = client.post(
            "/auth/register",
            json={
                "name": "",
                "email": "invalid-email",
                "password": "123",
                "role_id": "invalid-uuid",
            },
        )
        assert response.status_code == 422


# ============================================================
# Login API
# ============================================================

class TestLogin:

    def test_login_user_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.post(
            "/auth/login",
            json={"email": "missing@example.com", "password": "password123"},
        )

        assert response.status_code == 401

    def test_login_inactive_user(self, client, db):
        user = make_user(is_active=False)
        db.query.return_value = make_query(first=user)

        response = client.post(
            "/auth/login",
            json={"email": user.email, "password": "password123"},
        )

        assert response.status_code == 403

    def test_login_wrong_password(self, client, db):
        user = make_user()
        db.query.return_value = make_query(first=user)

        with patch.object(auth_router, "verify_password", return_value=False):
            response = client.post(
                "/auth/login",
                json={"email": user.email, "password": "wrong-password"},
            )

        assert response.status_code == 401

    def test_login_success_sets_cookies(self, client, db):
        user = make_user()
        db.query.return_value = make_query(first=user)

        with (
            patch.object(auth_router, "verify_password", return_value=True),
            patch.object(auth_router, "create_refresh_token", return_value="refresh-token"),
            patch.object(auth_router, "hash_refresh_token", return_value="refresh-hash"),
            patch.object(auth_router, "create_access_token", return_value="access-token"),
        ):
            response = client.post(
                "/auth/login",
                json={"email": user.email, "password": "password123"},
            )

        assert response.status_code == 200
        assert response.json()["message"] == "Login successful"
        assert response.json()["user_id"] == str(user.id)
        assert "access_token" in response.cookies
        assert "refresh_token" in response.cookies
        db.add.assert_called_once()
        db.flush.assert_called_once()
        db.commit.assert_called_once()

    def test_login_session_creation_failure_rolls_back(self, client, db):
        user = make_user()
        db.query.return_value = make_query(first=user)
        db.flush.side_effect = Exception("flush failed")

        with (
            patch.object(auth_router, "verify_password", return_value=True),
            patch.object(auth_router, "create_refresh_token", return_value="refresh-token"),
            patch.object(auth_router, "hash_refresh_token", return_value="refresh-hash"),
        ):
            response = client.post(
                "/auth/login",
                json={"email": user.email, "password": "password123"},
            )

        assert response.status_code == 500
        assert response.json()["detail"] == "Unable to create login session"
        db.rollback.assert_called_once()

    def test_login_invalid_payload(self, client):
        response = client.post(
            "/auth/login",
            json={"email": "bad-email", "password": ""},
        )
        assert response.status_code == 422


# ============================================================
# Refresh and logout APIs
# ============================================================

class TestTokenManagement:

    def test_refresh_without_cookie(self, client):
        response = client.post("/auth/refresh")

        assert response.status_code == 401
        assert response.json()["detail"] == "Refresh token not found"

    def test_refresh_invalid_token(self, client):
        with patch.object(auth_router, "verify_refresh_token", return_value=None):
            response = client.post(
                "/auth/refresh",
                cookies={"refresh_token": "bad-token"},
            )

        assert response.status_code == 401

    def test_refresh_missing_subject(self, client):
        with patch.object(
            auth_router,
            "verify_refresh_token",
            return_value={"type": "refresh"},
        ):
            response = client.post(
                "/auth/refresh",
                cookies={"refresh_token": "refresh-token"},
            )

        assert response.status_code == 401
        assert response.json()["detail"] == "Invalid refresh token payload"

    def test_refresh_session_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        with (
            patch.object(
                auth_router,
                "verify_refresh_token",
                return_value={"sub": str(uuid.uuid4())},
            ),
            patch.object(auth_router, "hash_refresh_token", return_value="token-hash"),
        ):
            response = client.post(
                "/auth/refresh",
                cookies={"refresh_token": "refresh-token"},
            )

        assert response.status_code == 401

    def test_refresh_user_inactive(self, client, db):
        session = make_session()
        inactive_user = make_user(is_active=False)
        db.query.side_effect = [
            make_query(first=session),
            make_query(first=inactive_user),
        ]

        with (
            patch.object(
                auth_router,
                "verify_refresh_token",
                return_value={"sub": str(session.user_id)},
            ),
            patch.object(auth_router, "hash_refresh_token", return_value="token-hash"),
        ):
            response = client.post(
                "/auth/refresh",
                cookies={"refresh_token": "refresh-token"},
            )

        assert response.status_code == 401

    def test_refresh_success(self, client, db):
        session = make_session()
        user = make_user()
        session.user_id = user.id
        db.query.side_effect = [
            make_query(first=session),
            make_query(first=user),
        ]

        with (
            patch.object(
                auth_router,
                "verify_refresh_token",
                return_value={"sub": str(user.id)},
            ),
            patch.object(auth_router, "hash_refresh_token", return_value="token-hash"),
            patch.object(auth_router, "create_access_token", return_value="new-access"),
        ):
            response = client.post(
                "/auth/refresh",
                cookies={"refresh_token": "refresh-token"},
            )

        assert response.status_code == 200
        assert response.json()["message"] == "Access token refreshed successfully"
        assert "access_token" in response.cookies

    def test_logout_without_cookie(self, client, db):
        response = client.post("/auth/logout")

        assert response.status_code == 200
        assert response.json()["message"] == "Logout successful"
        db.query.assert_not_called()

    def test_logout_revokes_session(self, client, db):
        session = make_session()
        session.is_revoked = False
        db.query.return_value = make_query(first=session)

        with patch.object(
            auth_router,
            "hash_refresh_token",
            return_value="token-hash",
        ):
            response = client.post(
                "/auth/logout",
                cookies={"refresh_token": "refresh-token"},
            )

        assert response.status_code == 200
        assert session.is_revoked is True
        assert session.revoked_at is not None
        db.commit.assert_called_once()


# ============================================================
# Current user API
# ============================================================

class TestCurrentUser:

    def test_get_current_user(self, client, current_user, db):
        db.query.return_value = make_query(
            all_results=[("DEVELOPER",), ("REVIEWER",)]
        )

        response = client.get("/auth/me")

        assert response.status_code == 200
        data = response.json()
        assert data["id"] == str(current_user.id)
        assert data["name"] == current_user.name
        assert data["email"] == current_user.email
        assert data["is_active"] is True
        assert data["roles"] == ["DEVELOPER", "REVIEWER"]


# ============================================================
# Profile image APIs
# ============================================================

class TestProfileImage:

    def test_upload_profile_image_success(self, client, current_user, db):
        result = {"secure_url": "https://example.com/profile.png"}

        with patch.object(
            auth_router,
            "upload_profile_image",
            new_callable=AsyncMock,
            return_value=result,
        ) as upload_mock:
            response = client.put(
                "/auth/profile-image",
                files={"file": ("profile.png", b"image-data", "image/png")},
            )

        assert response.status_code == 200
        assert response.json()["profile_image"] == result["secure_url"]
        assert current_user.profile_image == result["secure_url"]
        upload_mock.assert_awaited_once()
        db.commit.assert_called_once()
        db.refresh.assert_called_once_with(current_user)

    def test_upload_profile_image_service_error(self, client):
        with patch.object(
            auth_router,
            "upload_profile_image",
            new_callable=AsyncMock,
            side_effect=Exception("upload failed"),
        ):
            response = client.put(
                "/auth/profile-image",
                files={"file": ("profile.png", b"image-data", "image/png")},
            )

        assert response.status_code == 500

    def test_delete_profile_image_not_found(self, client, current_user):
        current_user.profile_image = None

        response = client.delete("/auth/profile-image")

        assert response.status_code == 404
        assert response.json()["detail"] == "Profile image not found"

    def test_delete_profile_image_success(self, client, current_user, db):
        current_user.profile_image = "https://example.com/old.png"

        with patch.object(auth_router, "delete_profile_image") as delete_mock:
            response = client.delete("/auth/profile-image")

        assert response.status_code == 200
        assert response.json()["message"] == "Profile image deleted successfully"
        assert current_user.profile_image is None
        delete_mock.assert_called_once_with(str(current_user.id))
        db.commit.assert_called_once()


# ============================================================
# Update profile name API
# ============================================================

class TestUpdateProfile:

    def test_update_username_success(self, client, current_user, db):
        response = client.patch(
            "/auth/profile",
            json={"name": "  Updated Name  "},
        )

        assert response.status_code == 200
        assert response.json()["name"] == "Updated Name"
        assert current_user.name == "Updated Name"
        db.commit.assert_called_once()
        db.refresh.assert_called_once_with(current_user)

    def test_update_username_too_short(self, client, db):
        response = client.patch("/auth/profile", json={"name": " A "})

        assert response.status_code == 422
        assert response.json()["detail"] == (
            "Username must contain at least 2 characters"
        )
        db.commit.assert_not_called()


# ============================================================
# Admin access and user creation
# ============================================================

class TestAdminUserManagement:

    def test_admin_access(self, client, current_user):
        response = client.get("/auth/admin-test")

        assert response.status_code == 200
        assert response.json() == {
            "message": "Admin access granted",
            "user": current_user.name,
            "role": "ADMIN",
        }

    def test_admin_create_duplicate_email(self, client, db):
        db.query.return_value = make_query(first=make_user())

        response = client.post(
            "/auth/admin/create-user",
            json=admin_create_payload(uuid.uuid4()),
        )

        assert response.status_code == 409

    def test_admin_create_role_not_found(self, client, db):
        db.query.side_effect = [
            make_query(first=None),
            make_query(first=None),
        ]

        response = client.post(
            "/auth/admin/create-user",
            json=admin_create_payload(uuid.uuid4()),
        )

        assert response.status_code == 404

    def test_admin_create_admin_role_forbidden(self, client, db):
        role = make_role("ADMIN")
        db.query.side_effect = [
            make_query(first=None),
            make_query(first=role),
        ]

        response = client.post(
            "/auth/admin/create-user",
            json=admin_create_payload(role.id),
        )

        assert response.status_code == 403

    def test_admin_create_user_success(self, client, db):
        role = make_role("DEVELOPER")
        db.query.side_effect = [
            make_query(first=None),
            make_query(first=role),
        ]

        with patch.object(auth_router, "hash_password", return_value="hashed"):
            response = client.post(
                "/auth/admin/create-user",
                json=admin_create_payload(role.id),
            )

        assert response.status_code == 201
        assert response.json()["message"] == "User created successfully"
        assert response.json()["role"] == "DEVELOPER"
        db.add.call_count == 2
        db.commit.assert_called_once()
        db.refresh.assert_called_once()


# ============================================================
# Admin user status and listing
# ============================================================

class TestAdminStatusAndList:

    def test_update_user_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.patch(
            f"/auth/admin/users/{uuid.uuid4()}/status",
            json={"is_active": False},
        )

        assert response.status_code == 404

    def test_admin_cannot_deactivate_self(self, client, current_user, db):
        # The endpoint compares the database user's ID with current_user.id.
        db.query.return_value = make_query(first=current_user)

        response = client.patch(
            f"/auth/admin/users/{current_user.id}/status",
            json={"is_active": False},
        )

        assert response.status_code == 400
        assert response.json()["detail"] == (
            "Admin cannot deactivate their own account"
        )
        db.commit.assert_not_called()

    def test_deactivate_user_revokes_sessions(self, client, db):
        user = make_user()
        active_session = make_session(user_id=user.id, revoked=False)
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[active_session]),
        ]

        response = client.patch(
            f"/auth/admin/users/{user.id}/status",
            json={"is_active": False},
        )

        assert response.status_code == 200
        assert response.json()["is_active"] is False
        assert active_session.is_revoked is True
        assert active_session.revoked_at is not None
        db.commit.assert_called_once()
        db.refresh.assert_called_once_with(user)

    def test_activate_user_success(self, client, db):
        user = make_user(is_active=False)
        db.query.return_value = make_query(first=user)

        response = client.patch(
            f"/auth/admin/users/{user.id}/status",
            json={"is_active": True},
        )

        assert response.status_code == 200
        assert response.json()["is_active"] is True
        db.commit.assert_called_once()

    def test_get_all_users(self, client, db):
        user = make_user()
        role = make_role("DEVELOPER")
        db.query.side_effect = [
            make_query(all_results=[user]),
            make_query(all_results=[role]),
        ]

        response = client.get("/auth/admin/users")

        assert response.status_code == 200
        assert len(response.json()) == 1
        assert response.json()[0]["email"] == user.email
        assert response.json()[0]["roles"] == ["DEVELOPER"]

    def test_get_user_roles_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.get(f"/auth/admin/users/{uuid.uuid4()}/roles")

        assert response.status_code == 404

    def test_get_user_roles_success(self, client, db):
        user = make_user()
        role = make_role("REVIEWER")
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[role]),
        ]

        response = client.get(f"/auth/admin/users/{user.id}/roles")

        assert response.status_code == 200
        assert response.json()["user_id"] == str(user.id)
        assert response.json()["roles"][0]["code"] == "REVIEWER"


# ============================================================
# Admin add roles API
# ============================================================

class TestAdminAddRoles:

    def test_add_roles_user_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.post(
            f"/auth/admin/users/{uuid.uuid4()}/roles/add",
            json={"add_role_ids": [str(uuid.uuid4())]},
        )

        assert response.status_code == 404

    def test_add_roles_empty(self, client, db):
        user = make_user()
        db.query.return_value = make_query(first=user)

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/add",
            json={"add_role_ids": []},
        )

        assert response.status_code == 400

    def test_add_roles_duplicate_ids(self, client, db):
        user = make_user()
        role_id = uuid.uuid4()
        db.query.return_value = make_query(first=user)

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/add",
            json={"add_role_ids": [str(role_id), str(role_id)]},
        )

        assert response.status_code == 400

    def test_add_roles_not_found(self, client, db):
        user = make_user()
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[]),
        ]

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/add",
            json={"add_role_ids": [str(uuid.uuid4())]},
        )

        assert response.status_code == 404

    def test_add_admin_role_forbidden(self, client, db):
        user = make_user()
        role = make_role("ADMIN")
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[role]),
        ]

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/add",
            json={"add_role_ids": [str(role.id)]},
        )

        assert response.status_code == 403

    def test_add_roles_success(self, client, db):
        user = make_user()
        role = make_role("REVIEWER")
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[role]),
            make_query(all_results=[]),
            make_query(all_results=[]),  # active sessions queried for revocation
        ]

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/add",
            json={"add_role_ids": [str(role.id)]},
        )

        assert response.status_code == 200
        assert response.json()["added_roles"] == ["REVIEWER"]
        db.add.assert_called_once()
        db.commit.assert_called_once()


# ============================================================
# Admin remove roles API
# ============================================================

class TestAdminRemoveRoles:

    def test_remove_roles_user_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.post(
            f"/auth/admin/users/{uuid.uuid4()}/roles/remove",
            json={"remove_role_ids": [str(uuid.uuid4())]},
        )

        assert response.status_code == 404

    def test_remove_roles_empty(self, client, db):
        user = make_user()
        db.query.return_value = make_query(first=user)

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/remove",
            json={"remove_role_ids": []},
        )

        assert response.status_code == 400

    def test_remove_roles_duplicate_ids(self, client, db):
        user = make_user()
        role_id = uuid.uuid4()
        db.query.return_value = make_query(first=user)

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/remove",
            json={"remove_role_ids": [str(role_id), str(role_id)]},
        )

        assert response.status_code == 400

    def test_remove_roles_not_found(self, client, db):
        user = make_user()
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[]),
        ]

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/remove",
            json={"remove_role_ids": [str(uuid.uuid4())]},
        )

        assert response.status_code == 404

    def test_remove_admin_role_forbidden(self, client, db):
        user = make_user()
        role = make_role("ADMIN")
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[role]),
        ]

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/remove",
            json={"remove_role_ids": [str(role.id)]},
        )

        assert response.status_code == 403

    def test_remove_last_role_rejected(self, client, db):
        user = make_user()
        role = make_role("DEVELOPER")
        assignment = MagicMock()
        assignment.role_id = role.id
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[role]),
            make_query(all_results=[assignment]),
        ]

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/remove",
            json={"remove_role_ids": [str(role.id)]},
        )

        assert response.status_code == 400
        assert response.json()["detail"] == "User must have at least one role"

    def test_remove_roles_success(self, client, db):
        user = make_user()
        role_to_remove = make_role("REVIEWER")
        remaining_role = make_role("DEVELOPER")
        assignment_remove = MagicMock()
        assignment_remove.role_id = role_to_remove.id
        assignment_keep = MagicMock()
        assignment_keep.role_id = remaining_role.id

        query_user = make_query(first=user)
        query_roles = make_query(all_results=[role_to_remove])
        query_assignments = make_query(
            all_results=[assignment_remove, assignment_keep]
        )
        query_delete = make_query()
        query_revoke = make_query(all_results=[])

        db.query.side_effect = [
            query_user,
            query_roles,
            query_assignments,
            query_delete,
            query_revoke,
        ]

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/remove",
            json={"remove_role_ids": [str(role_to_remove.id)]},
        )

        assert response.status_code == 200
        assert response.json()["removed_roles"] == ["REVIEWER"]
        query_delete.delete.assert_called_once_with(synchronize_session=False)
        db.commit.assert_called_once()


# ============================================================
# Admin replace roles API
# ============================================================

class TestAdminReplaceRoles:

    def test_replace_roles_user_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.put(
            f"/auth/admin/users/{uuid.uuid4()}/roles",
            json={"role_ids": [str(uuid.uuid4())]},
        )

        assert response.status_code == 404

    def test_replace_roles_duplicate_ids(self, client, db):
        user = make_user()
        role_id = uuid.uuid4()
        db.query.return_value = make_query(first=user)

        response = client.put(
            f"/auth/admin/users/{user.id}/roles",
            json={"role_ids": [str(role_id), str(role_id)]},
        )

        assert response.status_code == 400

    def test_replace_roles_not_found(self, client, db):
        user = make_user()
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[]),
        ]

        response = client.put(
            f"/auth/admin/users/{user.id}/roles",
            json={"role_ids": [str(uuid.uuid4())]},
        )

        assert response.status_code == 404

    def test_replace_admin_role_forbidden(self, client, db):
        user = make_user()
        role = make_role("ADMIN")
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[role]),
        ]

        response = client.put(
            f"/auth/admin/users/{user.id}/roles",
            json={"role_ids": [str(role.id)]},
        )

        assert response.status_code == 403

    def test_replace_roles_success(self, client, db):
        user = make_user()
        role_one = make_role("REVIEWER")
        role_two = make_role("APPROVER")
        delete_query = make_query()
        revoke_query = make_query(all_results=[])

        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[role_one, role_two]),
            delete_query,
            revoke_query,
        ]

        response = client.put(
            f"/auth/admin/users/{user.id}/roles",
            json={"role_ids": [str(role_one.id), str(role_two.id)]},
        )

        assert response.status_code == 200
        assert response.json()["roles"] == ["REVIEWER", "APPROVER"]
        delete_query.delete.assert_called_once_with(synchronize_session=False)
        assert db.add.call_count == 2
        db.commit.assert_called_once()

    def test_replace_roles_database_error_rolls_back(self, client, db):
        user = make_user()
        role = make_role("REVIEWER")
        db.query.side_effect = [
            make_query(first=user),
            make_query(all_results=[role]),
            make_query(),
            make_query(all_results=[]),
        ]
        db.commit.side_effect = Exception("commit failed")

        response = client.put(
            f"/auth/admin/users/{user.id}/roles",
            json={"role_ids": [str(role.id)]},
        )

        assert response.status_code == 500
        db.rollback.assert_called_once()
