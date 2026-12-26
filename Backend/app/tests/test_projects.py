from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.routers import projects as api


class FakeQuery:
    def __init__(self, first_result=None, all_result=None):
        self.first_result = first_result
        self.all_result = list(all_result or [])
        self.deleted = False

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
        self.deleted = True
        return 1


class FakeDB:
    def __init__(
        self,
        first_by_model=None,
        all_by_model=None,
        member_rows=None,
        role_user=None,
        role_assignment=None,
        user_first_results=None,
    ):
        self.first_by_model = first_by_model or {}
        self.all_by_model = all_by_model or {}
        self.member_rows = list(member_rows or [])
        self.role_user = role_user
        self.role_assignment = role_assignment
        # Optional ordered results for the successive User.first() calls in
        # get_project_details (reviewer, approver, release manager).
        self.user_first_results = list(user_first_results or [])
        self.added = []
        self.committed = False
        self.rolled_back = False
        self.refreshed = []
        self.queries = []

    def query(self, model):
        self.queries.append(model)

        # get_all_projects/get_project_details query ProjectMember.user_id,
        # which is a SQLAlchemy column expression rather than the model class.
        if model is api.ProjectMember.user_id:
            return FakeQuery(all_result=self.member_rows)

        if model is api.User:
            if self.user_first_results:
                return FakeQuery(
                    first_result=self.user_first_results.pop(0),
                    all_result=self.all_by_model.get(api.User, []),
                )
            return FakeQuery(
                first_result=self.first_by_model.get(api.User, self.role_user),
                all_result=self.all_by_model.get(api.User, []),
            )

        if model is api.UserRole:
            return FakeQuery(first_result=self.role_assignment)

        return FakeQuery(
            first_result=self.first_by_model.get(model),
            all_result=self.all_by_model.get(model, []),
        )

    def add(self, obj):
        self.added.append(obj)

    def flush(self):
        # SQLAlchemy models commonly receive their UUID/default id on flush.
        for obj in self.added:
            if getattr(obj, "id", None) is None:
                try:
                    obj.id = uuid4()
                except Exception:
                    pass

            # Emulate the Project model's default in this fake database.
            # create_project() leaves is_active to the model/database default.
            if isinstance(obj, api.Project) and getattr(obj, "is_active", None) is None:
                obj.is_active = True

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def refresh(self, obj):
        self.refreshed.append(obj)


@pytest.fixture
def admin():
    return SimpleNamespace(id=uuid4())


@pytest.fixture
def project():
    return SimpleNamespace(
        id=uuid4(),
        name="ECRMS Test Project",
        is_active=True,
        reviewer_id=uuid4(),
        approver_id=uuid4(),
        release_manager_id=uuid4(),
        created_by=uuid4(),
        created_at=None,
    )


@pytest.fixture
def valid_payload():
    return SimpleNamespace(
        name="ECRMS New Project",
        reviewer_id=uuid4(),
        approver_id=uuid4(),
        release_manager_id=uuid4(),
        developer_ids=[uuid4(), uuid4()],
    )


def db_with_project(project_obj):
    return FakeDB(first_by_model={api.Project: project_obj})


# ---------------------------- validate_user_role ----------------------------

def test_validate_user_role_success():
    user_id = uuid4()
    db = FakeDB(
        role_user=SimpleNamespace(id=user_id, is_active=True),
        role_assignment=SimpleNamespace(id=uuid4()),
    )

    assert api.validate_user_role(db, user_id, "REVIEWER") is None


def test_validate_user_role_user_not_found():
    user_id = uuid4()
    db = FakeDB(role_user=None)

    with pytest.raises(HTTPException) as exc:
        api.validate_user_role(db, user_id, "REVIEWER")

    assert exc.value.status_code == 400
    assert exc.value.detail == f"User {user_id} not found or inactive"


def test_validate_user_role_user_missing_required_role():
    user_id = uuid4()
    db = FakeDB(
        role_user=SimpleNamespace(id=user_id, is_active=True),
        role_assignment=None,
    )

    with pytest.raises(HTTPException) as exc:
        api.validate_user_role(db, user_id, "APPROVER")

    assert exc.value.status_code == 400
    assert exc.value.detail == f"User {user_id} does not have APPROVER role"


# ------------------------------- POST / --------------------------------

def test_create_project_success(monkeypatch, admin, valid_payload):
    monkeypatch.setattr(api, "validate_user_role", lambda *args: None)
    db = FakeDB()

    result = api.create_project(
        payload=valid_payload,
        current_user=admin,
        db=db,
    )

    assert result["message"] == "Project created and team assigned successfully"
    assert result["name"] == valid_payload.name
    assert result["developer_ids"] == [
        str(value) for value in set(valid_payload.developer_ids)
    ]
    assert result["reviewer_id"] == str(valid_payload.reviewer_id)
    assert result["approver_id"] == str(valid_payload.approver_id)
    assert result["release_manager_id"] == str(valid_payload.release_manager_id)
    assert result["created_by"] == str(admin.id)
    assert result["is_active"] is True
    assert db.committed is True
    assert db.rolled_back is False
    assert len(db.added) == 1 + len(valid_payload.developer_ids)


def test_create_project_duplicate_developer_ids(monkeypatch, admin, valid_payload):
    monkeypatch.setattr(api, "validate_user_role", lambda *args: None)
    duplicate_id = uuid4()
    valid_payload.developer_ids = [duplicate_id, duplicate_id]
    db = FakeDB()

    with pytest.raises(HTTPException) as exc:
        api.create_project(valid_payload, admin, db)

    assert exc.value.status_code == 400
    assert exc.value.detail == "Duplicate Developer IDs are not allowed"
    assert db.committed is False


def test_create_project_role_validation_error(monkeypatch, admin, valid_payload):
    def reject_role(db, user_id, required_role):
        raise HTTPException(status_code=400, detail=f"Invalid {required_role}")

    monkeypatch.setattr(api, "validate_user_role", reject_role)
    db = FakeDB()

    with pytest.raises(HTTPException) as exc:
        api.create_project(valid_payload, admin, db)

    assert exc.value.status_code == 400
    assert exc.value.detail == "Invalid REVIEWER"
    assert db.committed is False


def test_create_project_database_error_rolls_back(monkeypatch, admin, valid_payload):
    monkeypatch.setattr(api, "validate_user_role", lambda *args: None)
    db = FakeDB()

    def fail_commit():
        raise RuntimeError("database error")

    db.commit = fail_commit

    with pytest.raises(RuntimeError, match="database error"):
        api.create_project(valid_payload, admin, db)

    assert db.rolled_back is True


# -------------------------- PATCH /{id}/status --------------------------

def test_update_project_status_success(admin, project):
    db = db_with_project(project)

    result = api.update_project_status(
        project_id=project.id,
        is_active=False,
        current_user=admin,
        db=db,
    )

    assert result["message"] == "Project status updated successfully"
    assert result["project_id"] == str(project.id)
    assert result["name"] == project.name
    assert result["is_active"] is False
    assert db.committed is True
    assert db.refreshed == [project]


def test_update_project_status_not_found(admin):
    db = db_with_project(None)

    with pytest.raises(HTTPException) as exc:
        api.update_project_status(
            project_id=uuid4(),
            is_active=False,
            current_user=admin,
            db=db,
        )

    assert exc.value.status_code == 404
    assert exc.value.detail == "Project not found"
    assert db.committed is False


# ------------------------------- GET /all -------------------------------

def test_get_all_projects_success(admin):
    project_one = SimpleNamespace(
        id=uuid4(), name="Project One", is_active=True,
        reviewer_id=uuid4(), approver_id=uuid4(),
        release_manager_id=uuid4(), created_at=None,
    )
    project_two = SimpleNamespace(
        id=uuid4(), name="Project Two", is_active=False,
        reviewer_id=uuid4(), approver_id=uuid4(),
        release_manager_id=uuid4(), created_at=None,
    )
    member_one = uuid4()
    member_two = uuid4()
    db = FakeDB(
        all_by_model={api.Project: [project_one, project_two]},
        member_rows=[(member_one,), (member_two,)],
    )

    result = api.get_all_projects(current_user=admin, db=db)

    assert len(result) == 2
    assert result[0].id == project_one.id
    assert result[0].developer_ids == [member_one, member_two]
    assert result[1].id == project_two.id
    assert result[1].developer_ids == [member_one, member_two]


def test_get_all_projects_empty(admin):
    db = FakeDB(all_by_model={api.Project: []})

    result = api.get_all_projects(current_user=admin, db=db)

    assert result == []


# --------------------------- GET /{project_id} ---------------------------

def test_get_project_details_success(admin, project):
    reviewer = SimpleNamespace(id=project.reviewer_id, name="Test Reviewer")
    approver = SimpleNamespace(id=project.approver_id, name="Test Approver")
    release_manager = SimpleNamespace(
        id=project.release_manager_id, name="Test Release Manager"
    )
    developer = SimpleNamespace(id=uuid4(), name="Test Developer")

    db = FakeDB(
        first_by_model={api.Project: project},
        user_first_results=[reviewer, approver, release_manager],
        all_by_model={api.User: [developer]},
    )

    result = api.get_project_details(
        project_id=project.id,
        current_user=admin,
        db=db,
    )

    # The updated endpoint returns a dictionary containing named team members,
    # not a ProjectDetailsResponse object with reviewer_id/developer_ids.
    assert result["id"] == str(project.id)
    assert result["name"] == project.name
    assert result["is_active"] is True
    assert result["reviewer"] == {
        "id": str(reviewer.id),
        "name": reviewer.name,
    }
    assert result["approver"] == {
        "id": str(approver.id),
        "name": approver.name,
    }
    assert result["release_manager"] == {
        "id": str(release_manager.id),
        "name": release_manager.name,
    }
    assert result["developers"] == [
        {"id": str(developer.id), "name": developer.name}
    ]


def test_get_project_details_not_found(admin):
    db = db_with_project(None)

    with pytest.raises(HTTPException) as exc:
        api.get_project_details(
            project_id=uuid4(),
            current_user=admin,
            db=db,
        )

    assert exc.value.status_code == 404
    assert exc.value.detail == "Project not found"


# ------------------------------- PUT /{id} -------------------------------

def test_update_project_success(monkeypatch, admin, project, valid_payload):
    monkeypatch.setattr(api, "validate_user_role", lambda *args: None)
    db = db_with_project(project)

    result = api.update_project(
        project_id=project.id,
        payload=valid_payload,
        current_user=admin,
        db=db,
    )

    assert result["message"] == "Project updated successfully"
    assert result["project_id"] == str(project.id)
    assert result["name"] == valid_payload.name
    assert result["reviewer_id"] == str(valid_payload.reviewer_id)
    assert result["approver_id"] == str(valid_payload.approver_id)
    assert result["release_manager_id"] == str(valid_payload.release_manager_id)
    assert set(result["developer_ids"]) == {
        str(value) for value in valid_payload.developer_ids
    }
    assert db.committed is True
    assert db.rolled_back is False
    assert len(db.added) == len(valid_payload.developer_ids)


def test_update_project_not_found(monkeypatch, admin, valid_payload):
    monkeypatch.setattr(api, "validate_user_role", lambda *args: None)
    db = db_with_project(None)

    with pytest.raises(HTTPException) as exc:
        api.update_project(
            project_id=uuid4(),
            payload=valid_payload,
            current_user=admin,
            db=db,
        )

    assert exc.value.status_code == 404
    assert exc.value.detail == "Project not found"
    assert db.committed is False


def test_update_project_duplicate_developer_ids(
    monkeypatch, admin, project, valid_payload
):
    monkeypatch.setattr(api, "validate_user_role", lambda *args: None)
    duplicate_id = uuid4()
    valid_payload.developer_ids = [duplicate_id, duplicate_id]
    db = db_with_project(project)

    with pytest.raises(HTTPException) as exc:
        api.update_project(
            project_id=project.id,
            payload=valid_payload,
            current_user=admin,
            db=db,
        )

    assert exc.value.status_code == 400
    assert exc.value.detail == "Duplicate Developer IDs are not allowed"
    assert db.committed is False


def test_update_project_role_validation_error(
    monkeypatch, admin, project, valid_payload
):
    def reject_role(db, user_id, required_role):
        raise HTTPException(status_code=400, detail=f"Invalid {required_role}")

    monkeypatch.setattr(api, "validate_user_role", reject_role)
    db = db_with_project(project)

    with pytest.raises(HTTPException) as exc:
        api.update_project(
            project_id=project.id,
            payload=valid_payload,
            current_user=admin,
            db=db,
        )

    assert exc.value.status_code == 400
    assert exc.value.detail == "Invalid REVIEWER"
    assert db.committed is False


def test_update_project_database_error_rolls_back(
    monkeypatch, admin, project, valid_payload
):
    monkeypatch.setattr(api, "validate_user_role", lambda *args: None)
    db = db_with_project(project)

    def fail_commit():
        raise RuntimeError("database error")

    db.commit = fail_commit

    with pytest.raises(RuntimeError, match="database error"):
        api.update_project(
            project_id=project.id,
            payload=valid_payload,
            current_user=admin,
            db=db,
        )

    assert db.rolled_back is True
