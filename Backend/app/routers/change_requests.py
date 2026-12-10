
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.change_requests import ChangeRequest
from app.models.projects import Project
from app.models.users import User
from app.schemas.change_requests import ChangeRequestCreate,ChangeRequestUpdate,ReviewCreate,ApprovalCreate
from app.core.permissions import require_roles
from app.models.project_members import ProjectMember
from app.models.reviews import Review
from app.schemas.change_requests import ReviewCreate
from app.models.change_request_versions import ChangeRequestVersion
from app.models.approvals import Approval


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
    if change_request.status not in ["DRAFT", "REVIEW_REJECTED"]:
      raise HTTPException(
        status_code=400,
        detail="Only DRAFT or REVIEW_REJECTED Change Requests can be submitted"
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


@router.get("/review/pending")
def get_pending_change_requests(
    current_user: User = Depends(require_roles("REVIEWER")),
    db: Session = Depends(get_db)
):
    # Find projects assigned to this reviewer
    projects = db.query(Project).filter(
        Project.reviewer_id == current_user.id,
        Project.is_active == True
    ).all()

    project_ids = [project.id for project in projects]

    if not project_ids:
        return {
            "total": 0,
            "change_requests": []
        }

    # Get submitted Change Requests from assigned projects
    change_requests = db.query(ChangeRequest).filter(
        ChangeRequest.project_id.in_(project_ids),
        ChangeRequest.status == "SUBMITTED"
    ).order_by(
        ChangeRequest.requested_date.asc()
    ).all()

    return {
        "total": len(change_requests),
        "change_requests": [
            {
                "id": str(cr.id),
                "title": cr.title,
                "description": cr.description,
                "justification": cr.justification,
                "change_type": cr.change_type,
                "environment": cr.environment,
                "risk_level": cr.risk_level,
                "requested_date": cr.requested_date,
                "project_id": str(cr.project_id),
                "owner_id": str(cr.owner_id),
                "status": cr.status
            }
            for cr in change_requests
        ]
    }

@router.get("/review/{change_request_id}")
def get_change_request_details(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("REVIEWER")),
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

    # Verify reviewer is assigned to this project
    project = db.query(Project).filter(
        Project.id == change_request.project_id,
        Project.reviewer_id == current_user.id,
        Project.is_active == True
    ).first()

    if not project:
        raise HTTPException(
            status_code=403,
            detail="You are not assigned as reviewer for this project"
        )

    return {
        "id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "version": change_request.version,
        "description": change_request.description,
        "justification": change_request.justification,
        "implementation_details": change_request.implementation_details,
        "rollback_plan": change_request.rollback_plan,
        "change_type": change_request.change_type,
        "environment": change_request.environment,
        "risk_level": change_request.risk_level,
        "requested_date": change_request.requested_date,
        "security_review_required": change_request.security_review_required,
        "required_approvals": change_request.required_approvals,
        "project_id": str(change_request.project_id),
        "owner_id": str(change_request.owner_id)
    }

@router.post("/{change_request_id}/review")
def submit_review(
    change_request_id: UUID,
    payload: ReviewCreate,
    current_user: User = Depends(require_roles("REVIEWER")),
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

    # Verify reviewer assignment
    project = db.query(Project).filter(
        Project.id == change_request.project_id,
        Project.reviewer_id == current_user.id,
        Project.is_active == True
    ).first()

    if not project:
        raise HTTPException(
            status_code=403,
            detail="You are not assigned as reviewer for this project"
        )

    # Only submitted requests can be reviewed
    if change_request.status != "SUBMITTED":
        raise HTTPException(
            status_code=400,
            detail="Only SUBMITTED Change Requests can be reviewed"
        )

    # Validate review decision
    if payload.decision not in ["APPROVED", "REJECTED"]:
        raise HTTPException(
            status_code=400,
            detail="Decision must be APPROVED or REJECTED"
        )

    # Create review record
    review = Review(
        change_request_id=change_request.id,
        reviewer_id=current_user.id,
        type=payload.type,
        decision=payload.decision,
        comment=payload.comment,
        secrets=payload.secrets,
        dependencies=payload.dependencies,
        data_exposure=payload.data_exposure
    )

    db.add(review)

     # Validate rejection reason
    if payload.decision == "REJECTED":
        if not payload.comment or not payload.comment.strip():
            raise HTTPException(
                status_code=400,
                detail="Rejection reason is required"
            )

    # Update Change Request status
    if payload.decision == "APPROVED":
        change_request.status = "REVIEW_APPROVED"
    else:
        change_request.status = "REVIEW_REJECTED"
    
    db.commit()
    db.refresh(review)

    return {
        "message": "Review submitted successfully",
        "review_id": str(review.id),
        "change_request_id": str(change_request.id),
        "decision": review.decision,
        "status": change_request.status,
        "reviewer_id": str(review.reviewer_id)
    }

@router.get("/{change_request_id}/feedback")
def get_review_feedback(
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
            detail="You can view feedback only for your own Change Requests"
        )

    # Get review records
    reviews = db.query(Review).filter(
        Review.change_request_id == change_request_id
    ).order_by(
        Review.created_at.desc()
    ).all()

    return {
        "change_request_id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "total_reviews": len(reviews),
        "reviews": [
            {
                "review_id": str(review.id),
                "type": review.type,
                "decision": review.decision,
                "comment": review.comment,
                "secrets": review.secrets,
                "dependencies": review.dependencies,
                "data_exposure": review.data_exposure,
                "reviewer_id": str(review.reviewer_id),
                "created_at": review.created_at
            }
            for review in reviews
        ]
    }


@router.put("/{change_request_id}/edit")
def edit_rejected_change_request(
    change_request_id: UUID,
    payload: ChangeRequestUpdate,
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
            detail="You can edit only your own Change Requests"
        )

    # Only rejected requests can be edited
    if change_request.status != "REVIEW_REJECTED":
        raise HTTPException(
            status_code=400,
            detail="Only REJECTED Change Requests can be edited"
        )

     # Preserve previous version
    previous_version = ChangeRequestVersion(
        change_request_id=change_request.id,
        version_number=change_request.version,
        changed_by=current_user.id,
        change_reason="Reviewer feedback: " + (payload.justification or "Change Request updated")
    )

    db.add(previous_version)

    # Update Change Request details
    change_request.title = payload.title
    change_request.description = payload.description
    change_request.justification = payload.justification
    change_request.implementation_details = payload.implementation_details
    change_request.rollback_plan = payload.rollback_plan
    change_request.change_type = payload.change_type
    change_request.environment = payload.environment
    change_request.risk_level = payload.risk_level
    change_request.security_review_required = payload.security_review_required
    change_request.required_approvals = payload.required_approvals
    change_request.version += 1


    db.commit()
    db.refresh(change_request)

    return {
        "message": "Change Request updated successfully",
        "id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "version": change_request.version
    }


@router.get("/{change_request_id}/versions")
def get_change_request_versions(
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
            detail="You can view only your own Change Request versions"
        )

    # Get version history
    versions = db.query(ChangeRequestVersion).filter(
        ChangeRequestVersion.change_request_id == change_request_id
    ).order_by(
        ChangeRequestVersion.version_number.asc()
    ).all()

    return {
        "change_request_id": str(change_request.id),
        "title": change_request.title,
        "current_version": change_request.version,
        "total_versions": len(versions),
        "versions": [
            {
                "version_id": str(version.id),
                "version_number": version.version_number,
                "changed_by": str(version.changed_by),
                "change_reason": version.change_reason,
                "created_at": version.created_at
            }
            for version in versions
        ]
    }


@router.get("/approval/pending")
def get_pending_approval_requests(
    current_user: User = Depends(require_roles("APPROVER")),
    db: Session = Depends(get_db)
):
    # Find projects assigned to this approver
    projects = db.query(Project).filter(
        Project.approver_id == current_user.id,
        Project.is_active == True
    ).all()

    project_ids = [project.id for project in projects]

    if not project_ids:
        return {
            "total": 0,
            "change_requests": []
        }

    # Get reviewer-approved Change Requests
    change_requests = db.query(ChangeRequest).filter(
        ChangeRequest.project_id.in_(project_ids),
        ChangeRequest.status == "REVIEW_APPROVED"
    ).order_by(
        ChangeRequest.requested_date.asc()
    ).all()

    return {
        "total": len(change_requests),
        "change_requests": [
            {
                "id": str(cr.id),
                "title": cr.title,
                "description": cr.description,
                "change_type": cr.change_type,
                "environment": cr.environment,
                "risk_level": cr.risk_level,
                "version": cr.version,
                "required_approvals": cr.required_approvals,
                "project_id": str(cr.project_id),
                "owner_id": str(cr.owner_id),
                "status": cr.status
            }
            for cr in change_requests
        ]
    }


@router.post("/{change_request_id}/approve")
def submit_approval(
    change_request_id: UUID,
    payload: ApprovalCreate,
    current_user: User = Depends(require_roles("APPROVER")),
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

    # Verify approver assignment
    project = db.query(Project).filter(
        Project.id == change_request.project_id,
        Project.approver_id == current_user.id,
        Project.is_active == True
    ).first()

    if not project:
        raise HTTPException(
            status_code=403,
            detail="You are not assigned as approver for this project"
        )

    # Only reviewer-approved requests can be approved
    if change_request.status != "REVIEW_APPROVED":
        raise HTTPException(
            status_code=400,
            detail="Only REVIEW_APPROVED Change Requests can be approved"
        )

    # Validate decision
    if payload.decision not in ["APPROVED", "REJECTED"]:
        raise HTTPException(
            status_code=400,
            detail="Decision must be APPROVED or REJECTED"
        )

    # Rejection reason is mandatory
    if payload.decision == "REJECTED":
        if not payload.comment or not payload.comment.strip():
            raise HTTPException(
                status_code=400,
                detail="Rejection reason is required"
            )

    # Find approval round
    previous_approvals = db.query(Approval).filter(
        Approval.change_request_id == change_request.id
    ).count()

    approval = Approval(
        change_request_id=change_request.id,
        approver_id=current_user.id,
        approval_round=previous_approvals + 1,
        decision=payload.decision,
        comment=payload.comment
    )

    db.add(approval)

    # Update Change Request status
    if payload.decision == "APPROVED":
        change_request.status = "APPROVED"
    else:
        change_request.status = "APPROVAL_REJECTED"

    db.commit()
    db.refresh(approval)

    return {
        "message": "Approval submitted successfully",
        "approval_id": str(approval.id),
        "change_request_id": str(change_request.id),
        "decision": approval.decision,
        "approval_round": approval.approval_round,
        "status": change_request.status,
        "approver_id": str(approval.approver_id)
    }


@router.get("/{change_request_id}/approvals")
def get_approval_history(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("APPROVER")),
    db: Session = Depends(get_db)
):
    change_request = db.query(ChangeRequest).filter(
        ChangeRequest.id == change_request_id
    ).first()

    if not change_request:
        raise HTTPException(
            status_code=404,
            detail="Change Request not found"
        )

    project = db.query(Project).filter(
        Project.id == change_request.project_id,
        Project.approver_id == current_user.id
    ).first()

    if not project:
        raise HTTPException(
            status_code=403,
            detail="You are not assigned as approver for this project"
        )

    approvals = db.query(Approval).filter(
        Approval.change_request_id == change_request_id
    ).order_by(Approval.approval_round.asc()).all()

    return {
        "change_request_id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "total_approvals": len(approvals),
        "approvals": [
            {
                "approval_id": str(a.id),
                "approver_id": str(a.approver_id),
                "approval_round": a.approval_round,
                "decision": a.decision,
                "comment": a.comment,
                "created_at": a.created_at
            }
            for a in approvals
        ]
    }
