import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_check():
    response = client.get("/health/")

    assert response.status_code == 200

    assert response.json() == {
        "status": "healthy",
        "message": "ECRMS Backend is running"
    }