import sys
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from app.main import app
from app.db.session import get_db
from app.models.roles import Role


@pytest.fixture
def client():
    # Create mock database
    db = MagicMock()

    # Create mock roles
    mock_role_1 = MagicMock()
    mock_role_1.id = "123"
    mock_role_1.code = "ADMIN"
    mock_role_1.name = "Administrator"

    mock_role_2 = MagicMock()
    mock_role_2.id = "456"
    mock_role_2.code = "USER"
    mock_role_2.name = "User"

    # Configure mock database response
    db.query.return_value.all.return_value = [
        mock_role_1,
        mock_role_2
    ]

    # Override database dependency
    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as test_client:
            yield test_client, db
    finally:
        app.dependency_overrides.pop(get_db, None)


# Test 1: Get all roles successfully
def test_get_roles_success(client):
    test_client, db = client

    response = test_client.get("/roles/")

    assert response.status_code == 200

    assert response.json() == [
        {
            "id": "123",
            "code": "ADMIN",
            "name": "Administrator"
        },
        {
            "id": "456",
            "code": "USER",
            "name": "User"
        }
    ]

    db.query.assert_called_once_with(Role)
    db.query.return_value.all.assert_called_once()


# Test 2: Get roles when database is empty
def test_get_roles_empty(client):
    test_client, db = client

    # Return an empty roles list
    db.query.return_value.all.return_value = []

    response = test_client.get("/roles/")

    assert response.status_code == 200
    assert response.json() == []

    db.query.assert_called_once_with(Role)
    db.query.return_value.all.assert_called_once()
