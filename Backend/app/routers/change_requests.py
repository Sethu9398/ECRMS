
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.change_requests import ChangeRequest
from app.models.projects import Project
from app.models.users import User
from app.schemas.change_requests import ChangeRequestCreate
from app.core.permissions import require_roles
from app.models.project_members import ProjectMember

router = APIRouter(
    prefix="/change-requests",
    tags=["Change Requests"]
)


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_change_request(
    payload: ChangeRequestCreate,
    current_user: User = Depends(
        require_roles("DEVELOPER")
    ),
    db: Session = Depends(get_db)
):
    # Verify project exists and is active
    project = db.query(Project).filter(
        Project.id == payload.project_id,
        Project.is_active == True
    ).first()

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or inactive"
        )

     # Verify developer is assigned to this project
    membership = db.query(ProjectMember).filter(
        ProjectMember.project_id == payload.project_id,
        ProjectMember.user_id == current_user.id
    ).first()

    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not assigned to this project"
        )

    # Create change request as a draft
    change_request = ChangeRequest(
        title=payload.title,
        status="DRAFT",
        version=1,
        description=payload.description,
        justification=payload.justification,
        implementation_details=payload.implementation_details,
        rollback_plan=payload.rollback_plan,
        change_type=payload.change_type,
        environment=payload.environment,
        risk_level=payload.risk_level,
        requested_date=datetime.utcnow(),
        security_review_required=payload.security_review_required,
        required_approvals=payload.required_approvals,
        project_id=payload.project_id,
        owner_id=current_user.id
    )

    db.add(change_request)
    db.commit()
    db.refresh(change_request)

    return {
        "message": "Change request created successfully",
        "id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "version": change_request.version,
        "project_id": str(change_request.project_id),
        "owner_id": str(change_request.owner_id)
    }


@router.post("/{change_request_id}/submit")
def submit_change_request(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db)
):
    # Find Change Request
    change_request = db.query(ChangeRequest).filter(
        ChangeRequest.id == change_request_id
    ).first()

    if not change_request:
        raise HTTPException(
            status_code=404,
            detail="Change Request not found"
        )

    # Verify ownership
    if change_request.owner_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="You can submit only your own Change Requests"
        )

    # Only DRAFT requests can be submitted
    if change_request.status != "DRAFT":
        raise HTTPException(
            status_code=400,
            detail="Only DRAFT Change Requests can be submitted"
        )

    # Verify project is active
    project = db.query(Project).filter(
        Project.id == change_request.project_id,
        Project.is_active == True
    ).first()

    if not project:
        raise HTTPException(
            status_code=400,
            detail="Project is inactive"
        )

    change_request.status = "SUBMITTED"

    db.commit()
    db.refresh(change_request)

    return {
        "message": "Change Request submitted successfully",
        "id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "owner_id": str(change_request.owner_id)
    }