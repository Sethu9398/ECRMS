import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from fastapi.testclient import TestClient
from unittest.mock import MagicMock

from app.main import app
from app.db.session import get_db


def override_get_db():
    db = MagicMock()

    mock_role = MagicMock()
    mock_role.id = "123"
    mock_role.code = "ADMIN"
    mock_role.name = "Administrator"

    db.query.return_value.all.return_value = [mock_role]

    yield db


app.dependency_overrides[get_db] = override_get_db

client = TestClient(app)


def test_get_roles():
    response = client.get("/roles/")

    assert response.status_code == 200

    assert response.json() == [
        {
            "id": "123",
            "code": "ADMIN",
            "name": "Administrator"
        }
    ]

    app.dependency_overrides.clear()
