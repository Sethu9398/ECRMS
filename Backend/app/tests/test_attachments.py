from __future__ import annotations

from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from starlette.datastructures import Headers, UploadFile

from app.routers import attachments as api


# ---------------------------------------------------------------------------
# Fake SQLAlchemy query/session objects
# ---------------------------------------------------------------------------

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

    def query(self, *models):
        """Accept one or more entities, like SQLAlchemy Session.query()."""
        if not models:
            raise TypeError("query() requires at least one model or column")

        model = models[0]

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


# ---------------------------------------------------------------------------
# Fixtures and helpers
# ---------------------------------------------------------------------------

@pytest.fixture
def change_request():
    return SimpleNamespace(id=uuid4(), project_id=uuid4())


@pytest.fixture
def user():
    return SimpleNamespace(id=uuid4())


@pytest.fixture
def membership():
    return SimpleNamespace(id=uuid4())


def make_upload(filename="evidence.pdf", content=b"test file", content_type="application/pdf"):
    return UploadFile(
        filename=filename,
        file=BytesIO(content),
        headers=Headers({"content-type": content_type}),
    )


def make_db(change_request_obj=None, membership_obj=None, attachments=None):
    return FakeDB(
        first_by_model={
            api.ChangeRequest: change_request_obj,
            api.ProjectMember: membership_obj,
        },
        all_by_model={api.Attachment: attachments or []},
    )


def successful_upload_result(filename="stored/file", size=10):
    return {
        "public_id": filename,
        "bytes": size,
        "secure_url": f"https://files.example/{filename}",
    }


# ---------------------------------------------------------------------------
# POST /attachments/upload
# ---------------------------------------------------------------------------

@pytest.mark.anyio
async def test_upload_attachment_change_request_not_found(monkeypatch, user):
    db = make_db()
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
    db = make_db(change_request_obj=change_request)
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
async def test_upload_attachment_success(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)
    file_obj = make_upload("evidence.pdf", b"sample evidence")
    upload_mock = AsyncMock(return_value=successful_upload_result("stored/evidence", 14))
    audit_mock = Mock()

    monkeypatch.setattr(api, "upload_file", upload_mock)
    monkeypatch.setattr(api, "create_audit_log", audit_mock)

    result = await api.upload_attachment(
        change_request_id=str(change_request.id),
        purpose="EVIDENCE",
        files=[file_obj],
        current_user=user,
        db=db,
    )

    assert result["message"] == "Files uploaded successfully"
    assert result["change_request_id"] == str(change_request.id)
    assert result["total_files"] == 1
    assert len(result["attachments"]) == 1

    uploaded = result["attachments"][0]
    assert uploaded["original_name"] == "evidence.pdf"
    assert uploaded["stored_name"] == "stored/evidence"
    assert uploaded["file_size"] == 14
    assert uploaded["file_url"] == "https://files.example/stored/evidence"
    assert uploaded["attachment_id"]

    upload_mock.assert_awaited_once_with(file_obj)
    assert len(db.added) == 1
    assert db.committed is True
    assert db.rolled_back is False
    audit_mock.assert_called_once()
    assert file_obj.file.closed is True


@pytest.mark.anyio
async def test_upload_attachment_multiple_files(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)
    file_one = make_upload("one.pdf", b"one")
    file_two = make_upload("two.png", b"two", "image/png")
    upload_mock = AsyncMock(
        side_effect=[
            successful_upload_result("stored/one", 3),
            successful_upload_result("stored/two", 3),
        ]
    )
    audit_mock = Mock()

    monkeypatch.setattr(api, "upload_file", upload_mock)
    monkeypatch.setattr(api, "create_audit_log", audit_mock)

    result = await api.upload_attachment(
        change_request_id=str(change_request.id),
        purpose="EVIDENCE",
        files=[file_one, file_two],
        current_user=user,
        db=db,
    )

    assert result["total_files"] == 2
    assert [item["original_name"] for item in result["attachments"]] == [
        "one.pdf",
        "two.png",
    ]
    assert len(db.added) == 2
    assert db.committed is True
    assert upload_mock.await_count == 2
    # The current API invokes the audit loop inside the upload loop:
    # for two files, the first attachment is logged twice and the second once.
    assert audit_mock.call_count == 3
    assert file_one.file.closed is True
    assert file_two.file.closed is True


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
        AsyncMock(return_value=successful_upload_result()),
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
    assert exc.value.detail == "Unable to upload and save attachments"
    assert db.rolled_back is True


@pytest.mark.anyio
async def test_upload_attachment_audit_log_error_rolls_back(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)
    monkeypatch.setattr(
        api,
        "upload_file",
        AsyncMock(return_value=successful_upload_result()),
    )
    monkeypatch.setattr(
        api,
        "create_audit_log",
        Mock(side_effect=RuntimeError("audit unavailable")),
    )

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
    assert db.committed is False


@pytest.mark.anyio
async def test_upload_attachment_closes_files_after_success(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)
    file_obj = make_upload()
    monkeypatch.setattr(
        api,
        "upload_file",
        AsyncMock(return_value=successful_upload_result()),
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


@pytest.mark.anyio
async def test_upload_attachment_closes_files_after_failure(
    monkeypatch, change_request, user, membership
):
    db = make_db(change_request, membership)
    file_obj = make_upload()
    monkeypatch.setattr(
        api,
        "upload_file",
        AsyncMock(side_effect=RuntimeError("storage unavailable")),
    )
    monkeypatch.setattr(api, "create_audit_log", Mock())

    with pytest.raises(HTTPException):
        await api.upload_attachment(
            change_request_id=str(change_request.id),
            purpose="EVIDENCE",
            files=[file_obj],
            current_user=user,
            db=db,
        )

    assert file_obj.file.closed is True


# ---------------------------------------------------------------------------
# GET /attachments/{change_request_id}
# ---------------------------------------------------------------------------

def make_attachment(
    original_name,
    stored_name,
    content_type,
    file_size,
    purpose,
    created_at,
):
    return SimpleNamespace(
        id=uuid4(),
        original_name=original_name,
        stored_name=stored_name,
        content_type=content_type,
        file_size=file_size,
        purpose=purpose,
        created_at=created_at,
    )


def test_get_attachments_success(monkeypatch, change_request, user, membership):
    attachment_one = make_attachment(
        "one.pdf",
        "stored/one",
        "application/pdf",
        100,
        "EVIDENCE",
        "2026-12-01T10:00:00",
    )
    attachment_two = make_attachment(
        "two.png",
        "stored/two",
        "image/png",
        200,
        "SCREENSHOT",
        "2026-12-02T10:00:00",
    )
    db = make_db(
        change_request,
        membership,
        attachments=[attachment_one, attachment_two],
    )

    result = api.get_attachments(
        change_request_id=change_request.id,
        current_user=user,
        db=db,
    )

    assert result["change_request_id"] == str(change_request.id)
    assert result["total_files"] == 2
    assert len(result["attachments"]) == 2
    assert result["attachments"][0]["attachment_id"] == str(attachment_one.id)
    assert result["attachments"][0]["original_name"] == "one.pdf"
    assert result["attachments"][0]["stored_name"] == "stored/one"
    assert result["attachments"][0]["content_type"] == "application/pdf"
    assert result["attachments"][0]["file_size"] == 100
    assert result["attachments"][0]["purpose"] == "EVIDENCE"
    assert result["attachments"][1]["original_name"] == "two.png"
    assert result["attachments"][1]["purpose"] == "SCREENSHOT"


def test_get_attachments_empty_list(change_request, user, membership):
    db = make_db(change_request, membership, attachments=[])

    result = api.get_attachments(
        change_request_id=change_request.id,
        current_user=user,
        db=db,
    )

    assert result["change_request_id"] == str(change_request.id)
    assert result["total_files"] == 0
    assert result["attachments"] == []


def test_get_attachments_change_request_not_found(user):
    db = make_db()

    with pytest.raises(HTTPException) as exc:
        api.get_attachments(
            change_request_id=uuid4(),
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 404
    assert exc.value.detail == "Change Request not found"


def test_get_attachments_user_not_assigned(change_request, user):
    db = make_db(change_request_obj=change_request)

    with pytest.raises(HTTPException) as exc:
        api.get_attachments(
            change_request_id=change_request.id,
            current_user=user,
            db=db,
        )

    assert exc.value.status_code == 403
    assert exc.value.detail == "You are not assigned to this project"
