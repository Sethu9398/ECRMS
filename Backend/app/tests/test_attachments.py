from io import BytesIO 
import pytest
from types import SimpleNamespace
from uuid import uuid4
from unittest.mock import AsyncMock, Mock

from fastapi import HTTPException
from starlette.datastructures import Headers
from starlette.datastructures import UploadFile
from app.routers import attachments as api


def query(self, model):
    return FakeQuery(
        first_result=self.first_by_model.get(model),
        all_result=self.all_by_model.get(model, [])
    )

class FakeQuery:
    def __init__(self, first_result=None, all_result=None):
        self.first_result = first_result
        self.all_result = list(all_result or [])

    def filter(self, *args, **kwargs):
        return self

    def join(self, *args, **kwargs):
        return self

    def order_by(self, *args, **kwargs):
        return self

    def first(self):
        return self.first_result

    def all(self):
        return self.all_result

    def delete(self, synchronize_session=False):
        return 1



class FakeDB:
    def __init__(
        self,
        first_by_model=None,
        all_by_model=None,
        member_rows=None,
        role_user=None,
        role_assignment=None,
    ):
        self.first_by_model = first_by_model or {}
        self.all_by_model = all_by_model or {}
        self.member_rows = list(member_rows or [])
        self.role_user = role_user
        self.role_assignment = role_assignment

        self.added = []
        self.committed = False
        self.rolled_back = False
        self.refreshed = []

    def query(self, model):
        if model is api.ProjectMember.user_id:
            return FakeQuery(all_result=self.member_rows)

        if model is api.User:
            return FakeQuery(first_result=self.role_user)

        return FakeQuery(
            first_result=self.first_by_model.get(model),
            all_result=self.all_by_model.get(model, []),
        )

    def add(self, obj):
        self.added.append(obj)

    def flush(self):
        for obj in self.added:
            if getattr(obj, "id", None) is None:
                try:
                    obj.id = uuid4()
                except Exception:
                    pass

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def refresh(self, obj):
        self.refreshed.append(obj)


@pytest.fixture
def change_request():
    return SimpleNamespace(id=uuid4(), project_id=uuid4())


@pytest.fixture
def user():
    return SimpleNamespace(id=uuid4())

@pytest.fixture
def membership():
    return SimpleNamespace(id=uuid4())


def make_upload(filename="evidence.pdf", content=b"test file"):
    return UploadFile(
        filename=filename,
        file=BytesIO(content),
        headers=Headers({"content-type": "application/pdf"}),
    )


def make_db(change_request_obj=None, membership_obj=None, attachments=None):
    return FakeDB(
        first_by_model={
            api.ChangeRequest: change_request_obj,
            api.ProjectMember: membership_obj,
        },
        all_by_model={api.Attachment: attachments or []},
    )

# ------------------------------ POST /upload ------------------------------


@pytest.mark.anyio
async def test_upload_attachment_change_request_not_found(monkeypatch, user):
    db = make_db(change_request_obj=None, membership_obj=None)
    upload_mock = AsyncMock()
    monkeypatch.setattr(api, "upload_file", upload_mock)

    with pytest.raises(HTTPException) as exc:
        await api.upload_attachment(
            change_request_id=str(uuid4()),
            purpose="EVIDENCE",
            files=[make_upload()],
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 404
    assert exc.value.detail == "Change Request not found"
    upload_mock.assert_not_awaited()


@pytest.mark.anyio
async def test_upload_attachment_user_not_assigned(
    monkeypatch, change_request, user
):
    db = make_db(change_request_obj=change_request, membership_obj=None)
    upload_mock = AsyncMock()
    monkeypatch.setattr(api, "upload_file", upload_mock)

    with pytest.raises(HTTPException) as exc:
        await api.upload_attachment(
            change_request_id=str(change_request.id),
            purpose="EVIDENCE",
            files=[make_upload()],
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 403
    assert exc.value.detail == "You are not assigned to this project"
    upload_mock.assert_not_awaited()


@pytest.mark.anyio
async def test_upload_attachment_empty_file_list(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)
    upload_mock = AsyncMock()
    monkeypatch.setattr(api, "upload_file", upload_mock)

    with pytest.raises(HTTPException) as exc:
        await api.upload_attachment(
            change_request_id=str(change_request.id),
            purpose="EVIDENCE",
            files=[],
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 400
    assert exc.value.detail == "At least one file is required"
    upload_mock.assert_not_awaited()


@pytest.mark.anyio
async def test_upload_attachment_upload_service_error(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)
    upload_mock = AsyncMock(side_effect=RuntimeError("storage unavailable"))
    monkeypatch.setattr(api, "upload_file", upload_mock)
    monkeypatch.setattr(api, "create_audit_log", Mock())

    with pytest.raises(HTTPException) as exc:
        await api.upload_attachment(
            change_request_id=str(change_request.id),
            purpose="EVIDENCE",
            files=[make_upload()],
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 500
    assert exc.value.detail == "Unable to upload and save attachments"
    assert db.rolled_back is True
    assert db.committed is False


@pytest.mark.anyio
async def test_upload_attachment_database_commit_error(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)

    def fail_commit():
        raise RuntimeError("database unavailable")

    db.commit = fail_commit
    monkeypatch.setattr(
        api,
        "upload_file",
        AsyncMock(
            return_value={
                "public_id": "stored/file",
                "bytes": 10,
                "secure_url": "https://files.example/file",
            }
        ),
    )
    monkeypatch.setattr(api, "create_audit_log", Mock())

    with pytest.raises(HTTPException) as exc:
        await api.upload_attachment(
            change_request_id=str(change_request.id),
            purpose="EVIDENCE",
            files=[make_upload()],
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 500
    assert db.rolled_back is True


@pytest.mark.anyio
async def test_upload_attachment_closes_files_after_success(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)
    file_obj = make_upload()
    monkeypatch.setattr(
        api,
        "upload_file",
        AsyncMock(
            return_value={
                "public_id": "stored/file",
                "bytes": 10,
                "secure_url": "https://files.example/file",
            }
        ),
    )
    monkeypatch.setattr(api, "create_audit_log", Mock())

    await api.upload_attachment(
        change_request_id=str(change_request.id),
        purpose="EVIDENCE",
        files=[file_obj],
        current_user=user,
        db=db,
    )

    assert file_obj.file.closed is True


# ------------------------------ GET /{change_request_id} ------------------------------


def test_get_attachments_success(monkeypatch, change_request, user, membership):
    attachment_1 = SimpleNamespace(
        id=uuid4(),
        original_name="one.pdf",
        stored_name="stored/one",
        content_type="application/pdf",
        file_size=100,
        purpose="EVIDENCE",
        created_at="2026-12-01T10:00:00",
    )
    attachment_2 = SimpleNamespace(
        id=uuid4(),
        original_name="two.png",
        stored_name="stored/two",
        content_type="image/png",
        file_size=200,
        purpose="SCREENSHOT",
        created_at="2026-12-02T10:00:00",
    )
    db = make_db(
        change_request,
        membership,
        attachments=[attachment_1, attachment_2],
    )

    result = api.get_attachments(
        change_request_id=change_request.id,
        current_user=user,
        db=db,
    )

    assert result["change_request_id"] == str(change_request.id)
    assert result["total_files"] == 2
    assert len(result["attachments"]) == 2
    assert result["attachments"][0]["original_name"] == "one.pdf"
    assert result["attachments"][1]["purpose"] == "SCREENSHOT"


def test_get_attachments_empty_list(change_request, user, membership):
    db = make_db(change_request, membership, attachments=[])

    result = api.get_attachments(
        change_request_id=change_request.id,
        current_user=user,
        db=db,
    )

    assert result["total_files"] == 0
    assert result["attachments"] == []

def test_get_attachments_change_request_not_found(user):
    db = make_db(change_request_obj=None, membership_obj=None)

    with pytest.raises(HTTPException) as exc:
        api.get_attachments(
            change_request_id=uuid4(),
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 404
    assert exc.value.detail == "Change Request not found"


def test_get_attachments_user_not_assigned(change_request, user):
    db = make_db(change_request_obj=change_request, membership_obj=None)

    with pytest.raises(HTTPException) as exc:
        api.get_attachments(
            change_request_id=change_request.id,
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 403
    assert exc.value.detail == "You are not assigned to this project"


