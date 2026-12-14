import sys
import uuid
from pathlib import Path
from unittest.mock import MagicMock, patch, AsyncMock

import pytest
from fastapi.testclient import TestClient

# Add Backend directory to Python path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.main import app
from app.db.session import get_db
from app.core.dependencies import get_current_user
from app.core.permissions import require_roles
from app.routers import auth as auth_router
from app.models.users import User
from app.models.roles import Role
from app.models.user_roles import UserRole
from app.models.user_sessions import UserSession

# --------------------------------------------------
# Mock database query helper
# --------------------------------------------------


def make_query(first=None, all_results=None):
    query = MagicMock()

    query.filter.return_value = query
    query.join.return_value = query
    query.order_by.return_value = query

    query.first.return_value = first
    query.all.return_value = all_results or []

    return query


# --------------------------------------------------
# Fixtures
# --------------------------------------------------


@pytest.fixture
def db():
    return MagicMock()


@pytest.fixture
def current_user():
    user = MagicMock()

    user.id = uuid.uuid4()
    user.name = "Admin User"
    user.email = "admin@example.com"
    user.password_hash = "hashed_password"
    user.profile_image = None
    user.is_active = True

    return user


@pytest.fixture(autouse=True)
def override_dependencies(db, current_user):
    original_overrides = app.dependency_overrides.copy()
    admin_dependency_count = 0

    def override_get_db():
        yield db

    def override_current_user():
        return current_user

    def override_admin():
        return current_user

    def find_admin_dependencies(dependant):
        nonlocal admin_dependency_count

        for dependency in dependant.dependencies:
            dependency_call = dependency.call

            if (
                callable(dependency_call)
                and getattr(dependency_call, "__name__", "") == "role_checker"
            ):
                app.dependency_overrides[dependency_call] = override_admin
                admin_dependency_count += 1

            find_admin_dependencies(dependency)

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_current_user

    print("\n========== AUTH ROUTER DEBUG ==========")

    for route in auth_router.router.routes:
        dependant = getattr(route, "dependant", None)

        if dependant:
            find_admin_dependencies(dependant)

    print(f"\nAdmin dependencies overridden: {admin_dependency_count}")

    print("======================================")
    yield

    app.dependency_overrides.clear()
    app.dependency_overrides.update(original_overrides)


@pytest.fixture
def client():
    return TestClient(app)


# --------------------------------------------------
# Test data helpers
# --------------------------------------------------


def valid_register_data(role_id):
    return {
        "name": "Test Developer",
        "email": "developer@example.com",
        "password": "password123",
        "role_id": str(role_id),
    }


def valid_admin_data(role_id):
    return {
        "name": "New Developer",
        "email": "newdeveloper@example.com",
        "password": "password123",
        "role_id": str(role_id),
    }


def valid_user():
    user = MagicMock()
    user.id = uuid.uuid4()
    user.name = "Test User"
    user.email = "test@example.com"
    user.password_hash = "hashed_password"
    user.profile_image = None
    user.is_active = True

    return user


def valid_role(code="DEVELOPER"):
    role = MagicMock()
    role.id = uuid.uuid4()
    role.code = code
    role.name = code.title()

    return role


class TestRegistration:

    def test_delete_profile_image_success(self, client, current_user):
        current_user.profile_image = "https://example.com/image.png"

        with patch.object(auth_router, "delete_profile_image") as mock_delete:

            response = client.delete("/auth/profile-image")

        assert response.status_code == 200

        assert response.json() == {"message": "Profile image deleted successfully"}

        assert current_user.profile_image is None

        mock_delete.assert_called_once_with(str(current_user.id))

    def test_register_duplicate_email(self, client, db):
        db.query.return_value = make_query(first=valid_user())

        response = client.post("/auth/register", json=valid_register_data(uuid.uuid4()))

        assert response.status_code == 409
        assert response.json()["detail"] == "Email already registered"

    def test_register_role_not_found(self, client, db):
        db.query.side_effect = [make_query(first=None), make_query(first=None)]

        response = client.post("/auth/register", json=valid_register_data(uuid.uuid4()))

        assert response.status_code == 404

    def test_register_invalid_role(self, client, db):
        role = valid_role("ADMIN")

        db.query.side_effect = [make_query(first=None), make_query(first=role)]

        response = client.post("/auth/register", json=valid_register_data(role.id))

        assert response.status_code == 403


class TestLogin:

    def test_login_user_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.post(
            "/auth/login",
            json={"email": "unknown@example.com", "password": "password123"},
        )

        assert response.status_code == 401

    def test_login_inactive_user(self, client, db):
        user = valid_user()
        user.is_active = False

        db.query.return_value = make_query(first=user)

        response = client.post(
            "/auth/login", json={"email": user.email, "password": "password123"}
        )

        assert response.status_code == 403

    def test_login_wrong_password(self, client, db):
        user = valid_user()
        db.query.return_value = make_query(first=user)

        with patch.object(auth_router, "verify_password", return_value=False):

            response = client.post(
                "/auth/login", json={"email": user.email, "password": "password123"}
            )

        assert response.status_code == 401


class TestTokenManagement:

    def test_logout_success(self, client, db):
        response = client.post("/auth/logout")

        assert response.status_code == 200
        assert response.json()["message"] == "Logout successful"

    def test_logout_with_refresh_cookie(self, client, db):
        session = MagicMock()
        session.is_revoked = False

        db.query.return_value = make_query(first=session)

        with patch.object(
            auth_router, "hash_refresh_token", return_value="hashed_token"
        ):

            response = client.post(
                "/auth/logout", cookies={"refresh_token": "test_refresh_token"}
            )

        assert response.status_code == 200
        assert session.is_revoked is True

    def test_refresh_without_cookie(self, client):
        response = client.post("/auth/refresh")

        assert response.status_code == 401
        assert response.json()["detail"] == "Refresh token not found"

    def test_refresh_invalid_token(self, client):
        with patch.object(auth_router, "verify_refresh_token", return_value=None):

            response = client.post(
                "/auth/refresh", cookies={"refresh_token": "invalid_token"}
            )

        assert response.status_code == 401


class TestCurrentUser:

    def test_get_current_user(self, client, current_user):
        response = client.get("/auth/me")

        assert response.status_code == 200
        assert response.json()["name"] == current_user.name
        assert response.json()["email"] == current_user.email
        assert response.json()["is_active"] is True


class TestProfileImage:

    def test_delete_profile_image_not_found(self, client, current_user):
        current_user.profile_image = None

        response = client.delete("/auth/profile-image")

        assert response.status_code == 404

    def test_delete_profile_image_success(self, client, current_user):
        current_user.profile_image = "https://example.com/image.png"

        with patch.object(auth_router, "delete_profile_image") as mock_delete:

            response = client.delete("/auth/profile-image")

        assert response.status_code == 200

        assert response.json() == {"message": "Profile image deleted successfully"}

        assert current_user.profile_image is None

        mock_delete.assert_called_once_with(str(current_user.id))

    def test_upload_profile_image_success(self, client, current_user):
        upload_result = {"secure_url": "https://example.com/new-image.png"}

        with patch.object(
            auth_router,
            "upload_profile_image",
            new_callable=AsyncMock,
            return_value=upload_result,
        ):

            response = client.put(
                "/auth/profile-image",
                files={"file": ("profile.png", b"fake-image-content", "image/png")},
            )

        assert response.status_code == 200
        assert response.json()["profile_image"] == upload_result["secure_url"]


class TestAdmin:

    def test_admin_access(self, client):
        response = client.get("/auth/admin-test")

        assert response.status_code == 200
        assert response.json()["role"] == "ADMIN"

    def test_admin_create_duplicate_user(self, client, db):
        db.query.return_value = make_query(first=valid_user())

        response = client.post(
            "/auth/admin/create-user", json=valid_admin_data(uuid.uuid4())
        )

        assert response.status_code == 409

    def test_admin_create_role_not_found(self, client, db):
        db.query.side_effect = [make_query(first=None), make_query(first=None)]

        response = client.post(
            "/auth/admin/create-user", json=valid_admin_data(uuid.uuid4())
        )

        assert response.status_code == 404

    def test_admin_update_user_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.patch(
            f"/auth/admin/users/{uuid.uuid4()}/status", json={"is_active": False}
        )

        assert response.status_code == 404

    def test_admin_get_user_roles_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.get(f"/auth/admin/users/{uuid.uuid4()}/roles")

        assert response.status_code == 404

    def test_admin_add_roles_empty(self, client, db):
        user = valid_user()
        db.query.return_value = make_query(first=user)

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/add", json={"add_role_ids": []}
        )

        assert response.status_code == 400

    def test_admin_remove_roles_empty(self, client, db):
        user = valid_user()
        db.query.return_value = make_query(first=user)

        response = client.post(
            f"/auth/admin/users/{user.id}/roles/remove", json={"remove_role_ids": []}
        )

        assert response.status_code == 400

    def test_admin_replace_roles_user_not_found(self, client, db):
        db.query.return_value = make_query(first=None)

        response = client.put(
            f"/auth/admin/users/{uuid.uuid4()}/roles",
            json={"role_ids": [str(uuid.uuid4())]},
        )

        assert response.status_code == 404
