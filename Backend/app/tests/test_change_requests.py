import uuid
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.routers import change_requests as api
from app.schemas.change_requests import (
    ChangeRequestCreate,
    ChangeRequestUpdate,
    ReviewCreate,
    ApprovalCreate,
)
from app.schemas.deployments import (
    DeploymentCreate,
    DeploymentRollback,
    DeploymentLogCreate,
    DeploymentFailure,
)


class FakeQuery:
    def __init__(self, db):
        self.db = db

    def filter(self, *args, **kwargs):
        return self

    def join(self, *args, **kwargs):
        return self

    def order_by(self, *args, **kwargs):
        return self

    def first(self):
        return self.db.first_results.pop(0) if self.db.first_results else None

    def all(self):
        return self.db.all_results.pop(0) if self.db.all_results else []

    def count(self):
        return self.db.count_results.pop(0) if self.db.count_results else 0

    def scalar_subquery(self):
        return object()


class FakeDB:
    def __init__(self, first=None, all_=None, counts=None):
        self.first_results = list(first or [])
        self.all_results = list(all_ or [])
        self.count_results = list(counts or [])
        self.added = []
        self.committed = False
        self.flushed = False
        self.refreshed = []

    def query(self, *models):
        # SQLAlchemy Session.query accepts one or more selected entities.
        # The updated API uses query(ChangeRequest, Project.name, User.name)
        # for joined result rows, so the fake must accept the same signature.
        return FakeQuery(self)

    def add(self, obj):
        # SQLAlchemy normally assigns Python-side UUID defaults when flushing.
        if hasattr(obj, "id") and getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()
        self.added.append(obj)

    def flush(self):
        self.flushed = True

    def commit(self):
        self.committed = True

    def refresh(self, obj):
        self.refreshed.append(obj)
        if hasattr(obj, "id") and getattr(obj, "id", None) is None:
            obj.id = uuid.uuid4()


@pytest.fixture
def ids():
    return SimpleNamespace(
        user=uuid.uuid4(),
        other_user=uuid.uuid4(),
        project=uuid.uuid4(),
        cr=uuid.uuid4(),
        deployment=uuid.uuid4(),
    )


@pytest.fixture
def developer(ids):
    return SimpleNamespace(id=ids.user)


@pytest.fixture(autouse=True)
def mock_audit_log(monkeypatch):
    monkeypatch.setattr(api, "create_audit_log", lambda **kwargs: None)


def make_change_request(ids, owner_id=None, status="DRAFT", **kwargs):
    values = dict(
        id=ids.cr,
        title="Database migration",
        status=status,
        version=1,
        description="Update database schema",
        justification="Required for the new feature",
        implementation_details="Apply migration scripts",
        rollback_plan="Restore previous schema",
        change_type="FEATURE",
        environment="STAGING",
        risk_level="LOW",
        requested_date=datetime.utcnow(),
        security_review_required=False,
        required_approvals=1,
        project_id=ids.project,
        owner_id=owner_id or ids.user,
    )
    values.update(kwargs)
    return SimpleNamespace(**values)


def make_project(ids, **kwargs):
    values = dict(
        id=ids.project,
        is_active=True,
        reviewer_id=ids.user,
        approver_id=ids.user,
        release_manager_id=ids.user,
    )
    values.update(kwargs)
    return SimpleNamespace(**values)


def make_deployment(ids, status="SCHEDULED", **kwargs):
    values = dict(
        id=ids.deployment,
        change_request_id=ids.cr,
        project_id=ids.project,
        deployer_id=ids.user,
        environment="STAGING",
        status=status,
        start_at=datetime.utcnow() + timedelta(days=1),
        end_at=None,
        notes="Deploy after approval",
        rolled_back=False,
        rollback_reason=None,
        failure_reason=None,
        incident_ref=None,
    )
    values.update(kwargs)
    return SimpleNamespace(**values)


def create_payload(ids):
    return ChangeRequestCreate(
        project_id=ids.project,
        title="Database migration",
        description="Update database schema",
        justification="Required for the new feature",
        implementation_details="Apply migration scripts",
        rollback_plan="Restore previous schema",
        change_type="FEATURE",
        environment="STAGING",
        risk_level="LOW",
        security_review_required=False,
        required_approvals=1,
    )


def update_payload():
    return ChangeRequestUpdate(
        title="Updated migration",
        description="Updated schema description",
        justification="Updated justification",
        implementation_details="Run updated scripts",
        rollback_plan="Restore previous schema",
        change_type="FEATURE",
        environment="STAGING",
        risk_level="MEDIUM",
        security_review_required=False,
        required_approvals=2,
    )


# ---------------------------------------------------------------------------
# Change request creation and submission
# ---------------------------------------------------------------------------

def test_create_change_request_success(ids, developer):
    db = FakeDB(first=[make_project(ids), SimpleNamespace(id=uuid.uuid4())])
    result = api.create_change_request(create_payload(ids), developer, db)

    assert result["message"] == "Change request created successfully"
    assert result["status"] == "DRAFT"
    assert result["version"] == 1
    assert db.flushed and db.committed
    assert len(db.added) == 1


def test_create_change_request_project_not_found(ids, developer):
    db = FakeDB(first=[None])

    with pytest.raises(HTTPException) as exc:
        api.create_change_request(create_payload(ids), developer, db)

    assert exc.value.status_code == 404


def test_create_change_request_user_not_assigned(ids, developer):
    db = FakeDB(first=[make_project(ids), None])

    with pytest.raises(HTTPException) as exc:
        api.create_change_request(create_payload(ids), developer, db)

    assert exc.value.status_code == 403


def test_submit_change_request_success(ids, developer):
    cr = make_change_request(ids, status="DRAFT")
    db = FakeDB(first=[cr, make_project(ids)])

    result = api.submit_change_request(ids.cr, developer, db)

    assert result["status"] == "SUBMITTED"
    assert db.committed


@pytest.mark.parametrize("status", ["APPROVED", "SUBMITTED", "IN_PROGRESS"])
def test_submit_change_request_invalid_status(ids, developer, status):
    cr = make_change_request(ids, status=status)
    db = FakeDB(first=[cr])

    with pytest.raises(HTTPException) as exc:
        api.submit_change_request(ids.cr, developer, db)

    assert exc.value.status_code == 400


def test_submit_change_request_not_owner(ids, developer):
    cr = make_change_request(ids, owner_id=ids.other_user)
    db = FakeDB(first=[cr])

    with pytest.raises(HTTPException) as exc:
        api.submit_change_request(ids.cr, developer, db)

    assert exc.value.status_code == 403


def test_submit_change_request_missing(ids, developer):
    with pytest.raises(HTTPException) as exc:
        api.submit_change_request(ids.cr, developer, FakeDB(first=[None]))

    assert exc.value.status_code == 404


# ---------------------------------------------------------------------------
# Reviewer endpoints
# ---------------------------------------------------------------------------

def test_get_pending_change_requests_empty(ids):
    db = FakeDB(all_=[[]])
    result = api.get_pending_change_requests(SimpleNamespace(id=ids.user), db)
    assert result == {"total": 0, "change_requests": []}


def test_get_pending_change_requests_with_items(ids):
    project = make_project(ids)
    cr = make_change_request(ids, status="SUBMITTED")
    # The updated API selects ChangeRequest, project name and owner name.
    joined_row = (cr, "ECRMS Project", "Developer One")
    db = FakeDB(all_=[[project], [joined_row], []])

    result = api.get_pending_change_requests(SimpleNamespace(id=ids.user), db)

    assert result["total"] == 1
    item = result["change_requests"][0]
    assert item["status"] == "SUBMITTED"
    assert item["project_name"] == "ECRMS Project"
    assert item["owner_name"] == "Developer One"
    assert item["total_attachments"] == 0


def test_get_change_request_details_success(ids):
    cr = make_change_request(ids)
    db = FakeDB(first=[cr, make_project(ids)])

    result = api.get_change_request_details(
        ids.cr, SimpleNamespace(id=ids.user), db
    )

    assert result["id"] == str(ids.cr)
    assert result["title"] == cr.title


def test_get_change_request_details_missing(ids):
    with pytest.raises(HTTPException) as exc:
        api.get_change_request_details(
            ids.cr, SimpleNamespace(id=ids.user), FakeDB(first=[None])
        )
    assert exc.value.status_code == 404


def test_get_change_request_details_wrong_reviewer(ids):
    cr = make_change_request(ids)
    db = FakeDB(first=[cr, None])

    with pytest.raises(HTTPException) as exc:
        api.get_change_request_details(ids.cr, SimpleNamespace(id=ids.user), db)

    assert exc.value.status_code == 403


def test_submit_review_approved(ids):
    cr = make_change_request(ids, status="SUBMITTED")
    db = FakeDB(first=[cr, make_project(ids)])

    payload = ReviewCreate(
        type="SECURITY",
        decision="APPROVED",
        comment="Security review passed",
        secrets=False,
        dependencies=False,
        data_exposure=False,
    )
    result = api.submit_review(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert result["decision"] == "APPROVED"
    assert result["status"] == "REVIEW_APPROVED"
    assert db.committed


def test_submit_review_rejected_without_reason(ids):
    cr = make_change_request(ids, status="SUBMITTED")
    db = FakeDB(first=[cr, make_project(ids)])
    payload = ReviewCreate(type="SECURITY", decision="REJECTED", comment=" ")

    with pytest.raises(HTTPException) as exc:
        api.submit_review(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert exc.value.status_code == 400


def test_submit_review_wrong_status(ids):
    cr = make_change_request(ids, status="DRAFT")
    db = FakeDB(first=[cr, make_project(ids)])
    payload = ReviewCreate(type="SECURITY", decision="APPROVED")

    with pytest.raises(HTTPException) as exc:
        api.submit_review(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert exc.value.status_code == 400


def test_get_review_feedback_success(ids):
    cr = make_change_request(ids)
    review = SimpleNamespace(
        id=uuid.uuid4(),
        type="SECURITY",
        decision="APPROVED",
        comment="Passed",
        secrets=False,
        dependencies=False,
        data_exposure=False,
        reviewer_id=ids.user,
        created_at=datetime.utcnow(),
    )
    db = FakeDB(first=[cr], all_=[[review]])

    result = api.get_review_feedback(ids.cr, SimpleNamespace(id=ids.user), db)

    assert result["total_reviews"] == 1
    assert result["reviews"][0]["decision"] == "APPROVED"


def test_get_review_feedback_not_owner(ids):
    cr = make_change_request(ids, owner_id=ids.other_user)
    with pytest.raises(HTTPException) as exc:
        api.get_review_feedback(ids.cr, SimpleNamespace(id=ids.user), FakeDB(first=[cr]))
    assert exc.value.status_code == 403


def test_edit_rejected_change_request_success(ids, developer):
    cr = make_change_request(ids, status="REVIEW_REJECTED")
    db = FakeDB(first=[cr])

    result = api.edit_rejected_change_request(ids.cr, update_payload(), developer, db)

    assert result["version"] == 2
    assert result["title"] == "Updated migration"
    assert db.committed
    assert len(db.added) == 1


def test_edit_change_request_wrong_status(ids, developer):
    cr = make_change_request(ids, status="DRAFT")
    with pytest.raises(HTTPException) as exc:
        api.edit_rejected_change_request(
            ids.cr, update_payload(), developer, FakeDB(first=[cr])
        )
    assert exc.value.status_code == 400


def test_get_change_request_versions_success(ids, developer):
    cr = make_change_request(ids, version=2)
    version = SimpleNamespace(
        id=uuid.uuid4(),
        version_number=1,
        changed_by=ids.user,
        change_reason="Reviewer feedback",
        created_at=datetime.utcnow(),
    )
    db = FakeDB(first=[cr], all_=[[version]])

    result = api.get_change_request_versions(ids.cr, developer, db)

    assert result["current_version"] == 2
    assert result["total_versions"] == 1


# ---------------------------------------------------------------------------
# Approver endpoints
# ---------------------------------------------------------------------------

def test_get_pending_approval_requests_empty(ids):
    result = api.get_pending_approval_requests(
        SimpleNamespace(id=ids.user), FakeDB(all_=[[]])
    )
    assert result == {"total": 0, "change_requests": []}


def test_get_pending_approval_requests_with_items(ids):
    cr = make_change_request(ids, status="REVIEW_APPROVED")
    # The updated API returns joined rows and then queries the latest reviewer
    # record and attachments for each change request.
    joined_row = (cr, "ECRMS Project", "Developer One")
    reviewer_row = (SimpleNamespace(id=uuid.uuid4()), "Reviewer One")
    db = FakeDB(
        all_=[[make_project(ids)], [joined_row], []],
        first=[reviewer_row],
    )

    result = api.get_pending_approval_requests(SimpleNamespace(id=ids.user), db)

    assert result["total"] == 1
    item = result["change_requests"][0]
    assert item["status"] == "REVIEW_APPROVED"
    assert item["project_name"] == "ECRMS Project"
    assert item["owner_name"] == "Developer One"
    assert item["reviewer_name"] == "Reviewer One"
    assert item["total_attachments"] == 0


def test_submit_approval_success(ids):
    cr = make_change_request(ids, status="REVIEW_APPROVED")
    db = FakeDB(first=[cr, make_project(ids)], counts=[1])
    payload = ApprovalCreate(decision="APPROVED", comment="Approved")

    result = api.submit_approval(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert result["decision"] == "APPROVED"
    assert result["approval_round"] == 2
    assert result["status"] == "APPROVED"
    assert db.committed


def test_submit_approval_rejected_without_reason(ids):
    cr = make_change_request(ids, status="REVIEW_APPROVED")
    db = FakeDB(first=[cr, make_project(ids)])
    payload = ApprovalCreate(decision="REJECTED", comment=" ")

    with pytest.raises(HTTPException) as exc:
        api.submit_approval(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert exc.value.status_code == 400


def test_get_approval_history_success(ids):
    cr = make_change_request(ids, status="APPROVED")
    approval = SimpleNamespace(
        id=uuid.uuid4(),
        approver_id=ids.user,
        approval_round=1,
        decision="APPROVED",
        comment="Approved",
        created_at=datetime.utcnow(),
    )
    db = FakeDB(first=[cr, make_project(ids)], all_=[[approval]])

    result = api.get_approval_history(ids.cr, SimpleNamespace(id=ids.user), db)

    assert result["total_approvals"] == 1
    assert result["approvals"][0]["approval_round"] == 1


# ---------------------------------------------------------------------------
# Release manager and deployment endpoints
# ---------------------------------------------------------------------------

def test_get_pending_deployments_empty(ids):
    result = api.get_pending_deployments(
        SimpleNamespace(id=ids.user), FakeDB(all_=[[]])
    )
    assert result == {"total": 0, "change_requests": []}


def test_get_pending_deployments_with_items(ids):
    cr = make_change_request(ids, status="APPROVED")
    db = FakeDB(all_=[[make_project(ids)], [cr]])

    result = api.get_pending_deployments(SimpleNamespace(id=ids.user), db)

    assert result["total"] == 1
    assert result["change_requests"][0]["status"] == "APPROVED"


def test_schedule_deployment_success(ids):
    project = make_project(ids)
    cr = make_change_request(ids, status="APPROVED")
    db = FakeDB(first=[project, cr])
    payload = DeploymentCreate(
        change_request_id=ids.cr,
        environment="STAGING",
        start_at=datetime.utcnow() + timedelta(days=2),
        notes="Planned release",
    )

    result = api.schedule_deployment(ids.cr, payload, db, SimpleNamespace(id=ids.user))

    assert result["message"] == "Deployment scheduled successfully"
    assert result["deployment"]["status"] == "SCHEDULED"
    assert db.committed


def test_schedule_deployment_unapproved_change_request(ids):
    project = make_project(ids)
    cr = make_change_request(ids, status="DRAFT")
    db = FakeDB(first=[project, cr])
    payload = DeploymentCreate(
        change_request_id=ids.cr,
        environment="STAGING",
        start_at=datetime.utcnow() + timedelta(days=2),
    )

    with pytest.raises(HTTPException) as exc:
        api.schedule_deployment(ids.cr, payload, db, SimpleNamespace(id=ids.user))

    assert exc.value.status_code == 400


def test_get_deployments_success(ids):
    deployment = make_deployment(ids)
    db = FakeDB(first=[make_project(ids)], all_=[[deployment]])

    result = api.get_deployments(ids.cr, db, SimpleNamespace(id=ids.user))

    assert result["total_deployments"] == 1
    assert result["deployments"][0]["status"] == "SCHEDULED"


def test_start_deployment_success(ids):
    deployment = make_deployment(ids, status="SCHEDULED")
    db = FakeDB(first=[deployment])

    result = api.start_deployment(ids.deployment, db, SimpleNamespace(id=ids.user))

    assert result["status"] == "IN_PROGRESS"
    assert db.committed
    assert len(db.added) == 1  # deployment log


def test_start_deployment_wrong_status(ids):
    deployment = make_deployment(ids, status="COMPLETED")
    with pytest.raises(HTTPException) as exc:
        api.start_deployment(
            ids.deployment, FakeDB(first=[deployment]), SimpleNamespace(id=ids.user)
        )
    assert exc.value.status_code == 400


def test_complete_deployment_success(ids):
    deployment = make_deployment(ids, status="IN_PROGRESS")
    db = FakeDB(first=[deployment])

    result = api.complete_deployment(ids.deployment, db, SimpleNamespace(id=ids.user))

    assert result["status"] == "COMPLETED"
    assert deployment.end_at is not None
    assert db.committed


def test_rollback_deployment_success(ids):
    deployment = make_deployment(ids, status="COMPLETED")
    db = FakeDB(first=[deployment])
    payload = DeploymentRollback(rollback_reason="Critical production issue")

    result = api.rollback_deployment(
        ids.deployment, payload, db, SimpleNamespace(id=ids.user)
    )

    assert result["status"] == "ROLLED_BACK"
    assert result["rolled_back"] is True
    assert db.committed


def test_create_deployment_log_success(ids):
    deployment = make_deployment(ids)
    db = FakeDB(first=[deployment])
    payload = DeploymentLogCreate(step="DATABASE_BACKUP", message="Backup completed")

    result = api.create_deployment_log(
        ids.deployment, payload, db, SimpleNamespace(id=ids.user)
    )

    assert result["message"] == "Deployment log created successfully"
    assert result["log"]["step"] == "DATABASE_BACKUP"
    assert db.committed


def test_get_deployment_logs_success(ids):
    deployment = make_deployment(ids)
    log = SimpleNamespace(
        id=uuid.uuid4(),
        actor_id=ids.user,
        step="DATABASE_BACKUP",
        message="Backup completed",
        created_at=datetime.utcnow(),
    )
    db = FakeDB(first=[deployment], all_=[[log]])

    result = api.get_deployment_logs(ids.deployment, db, SimpleNamespace(id=ids.user))

    assert result["total_logs"] == 1
    assert result["logs"][0]["step"] == "DATABASE_BACKUP"


def test_fail_deployment_success(ids):
    deployment = make_deployment(ids, status="IN_PROGRESS")
    db = FakeDB(first=[deployment])
    payload = DeploymentFailure(
        failure_reason="Health check failed",
        incident_ref="INC-1001",
    )

    result = api.fail_deployment(
        ids.deployment, payload, db, SimpleNamespace(id=ids.user)
    )

    assert result["status"] == "FAILED"
    assert result["failure_reason"] == "Health check failed"
    assert db.committed


def test_get_audit_logs_success(ids):
    audit = SimpleNamespace(
        id=uuid.uuid4(),
        actor_id=ids.user,
        action="CREATE",
        entity_type="CHANGE_REQUEST",
        entity_id=ids.cr,
        details={"status": "DRAFT"},
        request_id=None,
        ip_address="127.0.0.1",
        user_agent="pytest",
        created_at=datetime.utcnow(),
    )
    result = api.get_audit_logs(FakeDB(all_=[[audit]]), SimpleNamespace(id=ids.user))

    assert result["total_logs"] == 1
    assert result["audit_logs"][0]["action"] == "CREATE"


# ---------------------------------------------------------------------------
# Pydantic request validation
# ---------------------------------------------------------------------------

def test_change_request_create_rejects_short_title(ids):
    with pytest.raises(Exception):
        ChangeRequestCreate(
            project_id=ids.project,
            title="AB",
            description="Description",
            justification="Reason",
            implementation_details="Implementation",
            rollback_plan="Rollback",
            change_type="FEATURE",
            environment="STAGING",
            risk_level="LOW",
            required_approvals=1,
        )


def test_change_request_create_rejects_zero_approvals(ids):
    with pytest.raises(Exception):
        ChangeRequestCreate(
            project_id=ids.project,
            title="Valid title",
            description="Description",
            justification="Reason",
            implementation_details="Implementation",
            rollback_plan="Rollback",
            change_type="FEATURE",
            environment="STAGING",
            risk_level="LOW",
            required_approvals=0,
        )


def test_deployment_rollback_rejects_short_reason():
    with pytest.raises(Exception):
        DeploymentRollback(rollback_reason="No")


# ---------------------------------------------------------------------------
# Updated API helper functions and additional endpoint validation
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    ("content_type", "expected"),
    [
        ("image/png", "image"),
        ("image/jpeg", "image"),
        ("application/pdf", "image"),
        ("application/postscript", "image"),
        ("video/mp4", "video"),
        ("audio/mpeg", "video"),
        ("application/zip", "raw"),
        ("text/plain", "raw"),
        ("", "raw"),
        (None, "raw"),
    ],
)
def test_get_cloudinary_resource_type(content_type, expected):
    assert api.get_cloudinary_resource_type(content_type) == expected


def test_get_my_change_requests_empty(ids, developer):
    result = api.get_my_change_requests(developer, FakeDB(all_=[[]]))
    assert result == {"total": 0, "change_requests": []}


def test_get_my_change_requests_includes_attachments(ids, developer, monkeypatch):
    cr = make_change_request(ids)
    attachment = SimpleNamespace(
        id=uuid.uuid4(),
        original_name="design.pdf",
        stored_name="ecrms/design",
        content_type="application/pdf",
        file_size=1234,
        purpose="DESIGN",
        created_at=datetime.utcnow(),
    )
    monkeypatch.setattr(api, "build_attachment_file_url", lambda item: "https://files.test/design.pdf")
    db = FakeDB(all_=[[cr], [attachment]])

    result = api.get_my_change_requests(developer, db)

    assert result["total"] == 1
    item = result["change_requests"][0]
    assert item["total_attachments"] == 1
    assert item["attachments"][0]["original_name"] == "design.pdf"
    assert item["attachments"][0]["resource_type"] == "image"
    assert item["attachments"][0]["file_url"] == "https://files.test/design.pdf"


def test_get_approved_change_requests_empty(ids):
    result = api.get_approved_change_requests(
        SimpleNamespace(id=ids.user), FakeDB(all_=[[]])
    )
    assert result == {"total": 0, "change_requests": []}


def test_get_approved_change_requests_with_joined_row(ids, monkeypatch):
    cr = make_change_request(ids, status="REVIEW_APPROVED")
    joined_row = (cr, "ECRMS Project", "Developer One")
    db = FakeDB(all_=[[make_project(ids)], [joined_row], []])
    monkeypatch.setattr(api, "build_attachment_file_url", lambda item: "url")

    result = api.get_approved_change_requests(SimpleNamespace(id=ids.user), db)

    assert result["total"] == 1
    item = result["change_requests"][0]
    assert item["status"] == "REVIEW_APPROVED"
    assert item["project_name"] == "ECRMS Project"
    assert item["owner_name"] == "Developer One"


def test_get_pending_approval_requests_reviewer_name_fallback(ids):
    cr = make_change_request(ids, status="REVIEW_APPROVED")
    joined_row = (cr, "ECRMS Project", "Developer One")
    db = FakeDB(
        all_=[[make_project(ids)], [joined_row], []],
        first=[None],
    )

    result = api.get_pending_approval_requests(SimpleNamespace(id=ids.user), db)

    assert result["change_requests"][0]["reviewer_name"] == "Reviewer name unavailable"


def test_submit_change_request_inactive_project(ids, developer):
    cr = make_change_request(ids, status="DRAFT")
    db = FakeDB(first=[cr, None])

    with pytest.raises(HTTPException) as exc:
        api.submit_change_request(ids.cr, developer, db)

    assert exc.value.status_code == 400


def test_submit_change_request_allows_review_rejected(ids, developer):
    cr = make_change_request(ids, status="REVIEW_REJECTED")
    db = FakeDB(first=[cr, make_project(ids)])

    result = api.submit_change_request(ids.cr, developer, db)

    assert result["status"] == "SUBMITTED"
    assert db.committed


def test_submit_review_rejected_with_reason(ids):
    cr = make_change_request(ids, status="SUBMITTED")
    db = FakeDB(first=[cr, make_project(ids)])
    payload = ReviewCreate(
        type="SECURITY",
        decision="REJECTED",
        comment="Security controls need improvement",
        secrets=False,
        dependencies=False,
        data_exposure=False,
    )

    result = api.submit_review(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert result["decision"] == "REJECTED"
    assert result["status"] == "REVIEW_REJECTED"
    assert db.committed


def test_submit_review_wrong_reviewer(ids):
    cr = make_change_request(ids, status="SUBMITTED")
    db = FakeDB(first=[cr, None])
    payload = ReviewCreate(type="SECURITY", decision="APPROVED")

    with pytest.raises(HTTPException) as exc:
        api.submit_review(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert exc.value.status_code == 403


def test_edit_rejected_change_request_not_owner(ids, developer):
    cr = make_change_request(ids, owner_id=ids.other_user, status="REVIEW_REJECTED")

    with pytest.raises(HTTPException) as exc:
        api.edit_rejected_change_request(ids.cr, update_payload(), developer, FakeDB(first=[cr]))

    assert exc.value.status_code == 403


def test_get_change_request_versions_not_owner(ids, developer):
    cr = make_change_request(ids, owner_id=ids.other_user)

    with pytest.raises(HTTPException) as exc:
        api.get_change_request_versions(ids.cr, developer, FakeDB(first=[cr]))

    assert exc.value.status_code == 403


def test_submit_approval_rejected_with_reason(ids):
    cr = make_change_request(ids, status="REVIEW_APPROVED")
    db = FakeDB(first=[cr, make_project(ids)], counts=[0])
    payload = ApprovalCreate(decision="REJECTED", comment="Risk is too high")

    result = api.submit_approval(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert result["decision"] == "REJECTED"
    assert result["approval_round"] == 1
    assert result["status"] == "APPROVAL_REJECTED"
    assert db.committed


def test_submit_approval_wrong_project_assignment(ids):
    cr = make_change_request(ids, status="REVIEW_APPROVED")
    db = FakeDB(first=[cr, None])
    payload = ApprovalCreate(decision="APPROVED", comment="Approved")

    with pytest.raises(HTTPException) as exc:
        api.submit_approval(ids.cr, payload, SimpleNamespace(id=ids.user), db)

    assert exc.value.status_code == 403


def test_schedule_deployment_inactive_or_unassigned_project(ids):
    payload = DeploymentCreate(
        change_request_id=ids.cr,
        environment="STAGING",
        start_at=datetime.utcnow() + timedelta(days=2),
    )

    with pytest.raises(HTTPException) as exc:
        api.schedule_deployment(
            ids.cr, payload, FakeDB(first=[None]), SimpleNamespace(id=ids.user)
        )

    assert exc.value.status_code == 404


def test_schedule_deployment_start_time_in_past(ids):
    project = make_project(ids)
    cr = make_change_request(ids, status="APPROVED")
    db = FakeDB(first=[project, cr])
    payload = DeploymentCreate(
        change_request_id=ids.cr,
        environment="STAGING",
        start_at=datetime.utcnow() - timedelta(minutes=1),
    )

    with pytest.raises(HTTPException) as exc:
        api.schedule_deployment(ids.cr, payload, db, SimpleNamespace(id=ids.user))

    assert exc.value.status_code == 400


@pytest.mark.parametrize(
    ("endpoint", "initial_status", "expected_status"),
    [
        ("start", "COMPLETED", 400),
        ("complete", "SCHEDULED", 400),
        ("rollback", "IN_PROGRESS", 400),
        ("fail", "SCHEDULED", 400),
    ],
)
def test_deployment_transition_rejects_invalid_status(
    ids, endpoint, initial_status, expected_status
):
    deployment = make_deployment(ids, status=initial_status)
    db = FakeDB(first=[deployment])
    user = SimpleNamespace(id=ids.user)

    with pytest.raises(HTTPException) as exc:
        if endpoint == "start":
            api.start_deployment(ids.deployment, db, user)
        elif endpoint == "complete":
            api.complete_deployment(ids.deployment, db, user)
        elif endpoint == "rollback":
            api.rollback_deployment(
                ids.deployment,
                DeploymentRollback(rollback_reason="Rollback required"),
                db,
                user,
            )
        else:
            api.fail_deployment(
                ids.deployment,
                DeploymentFailure(failure_reason="Health check failed"),
                db,
                user,
            )

    assert exc.value.status_code == expected_status


def test_get_deployments_project_not_assigned(ids):
    with pytest.raises(HTTPException) as exc:
        api.get_deployments(
            ids.cr, FakeDB(first=[None]), SimpleNamespace(id=ids.user)
        )
    assert exc.value.status_code == 404


def test_start_deployment_not_found(ids):
    with pytest.raises(HTTPException) as exc:
        api.start_deployment(
            ids.deployment, FakeDB(first=[None]), SimpleNamespace(id=ids.user)
        )
    assert exc.value.status_code == 404


def test_complete_deployment_not_found(ids):
    with pytest.raises(HTTPException) as exc:
        api.complete_deployment(
            ids.deployment, FakeDB(first=[None]), SimpleNamespace(id=ids.user)
        )
    assert exc.value.status_code == 404


def test_rollback_deployment_not_found(ids):
    with pytest.raises(HTTPException) as exc:
        api.rollback_deployment(
            ids.deployment,
            DeploymentRollback(rollback_reason="Rollback required"),
            FakeDB(first=[None]),
            SimpleNamespace(id=ids.user),
        )
    assert exc.value.status_code == 404


def test_create_deployment_log_not_found(ids):
    with pytest.raises(HTTPException) as exc:
        api.create_deployment_log(
            ids.deployment,
            DeploymentLogCreate(step="CHECK", message="Checked"),
            FakeDB(first=[None]),
            SimpleNamespace(id=ids.user),
        )
    assert exc.value.status_code == 404


def test_get_deployment_logs_not_found(ids):
    with pytest.raises(HTTPException) as exc:
        api.get_deployment_logs(
            ids.deployment, FakeDB(first=[None]), SimpleNamespace(id=ids.user)
        )
    assert exc.value.status_code == 404


def test_fail_deployment_not_found(ids):
    with pytest.raises(HTTPException) as exc:
        api.fail_deployment(
            ids.deployment,
            DeploymentFailure(failure_reason="Health check failed"),
            FakeDB(first=[None]),
            SimpleNamespace(id=ids.user),
        )
    assert exc.value.status_code == 404


def test_get_approval_history_wrong_project(ids):
    cr = make_change_request(ids)
    with pytest.raises(HTTPException) as exc:
        api.get_approval_history(
            ids.cr, SimpleNamespace(id=ids.user), FakeDB(first=[cr, None])
        )
    assert exc.value.status_code == 403


def test_get_audit_logs_empty(ids):
    result = api.get_audit_logs(FakeDB(all_=[[]]), SimpleNamespace(id=ids.user))
    assert result == {"total_logs": 0, "audit_logs": []}
