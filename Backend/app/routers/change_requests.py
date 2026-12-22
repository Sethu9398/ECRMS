from datetime import datetime
import os
from uuid import UUID
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.change_requests import ChangeRequest
from app.models.projects import Project
from app.models.users import User
from app.schemas.change_requests import (
    ChangeRequestCreate,
    ChangeRequestUpdate,
    ReviewCreate,
    ApprovalCreate,
)
from app.core.permissions import require_roles
from app.models.project_members import ProjectMember
from app.models.reviews import Review
from app.schemas.change_requests import ReviewCreate
from app.models.change_request_versions import ChangeRequestVersion
from app.models.approvals import Approval
from app.models.deployments import Deployment
from app.schemas.deployments import (
    DeploymentCreate,
    DeploymentRollback,
    DeploymentLogCreate,
    DeploymentFailure,
)
from app.models.deployment_logs import DeploymentLog
from app.models.audit_logs import AuditLog
from app.models.attachments import Attachment
from app.services.audit_log import create_audit_log

import cloudinary.utils
import app.core.cloudinary_config  

router = APIRouter(prefix="/change-requests", tags=["Change Requests"])


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_change_request(
    payload: ChangeRequestCreate,
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db),
):
    # Verify project exists and is active
    project = (
        db.query(Project)
        .filter(Project.id == payload.project_id, Project.is_active == True)
        .first()
    )

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or inactive",
        )

    # Verify developer is assigned to this project
    membership = (
        db.query(ProjectMember)
        .filter(
            ProjectMember.project_id == payload.project_id,
            ProjectMember.user_id == current_user.id,
        )
        .first()
    )

    if not membership:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not assigned to this project",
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
        owner_id=current_user.id,
    )

    db.add(change_request)

    db.flush()

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="CREATE",
        entity_type="CHANGE_REQUEST",
        entity_id=change_request.id,
        details={
            "title": change_request.title,
            "status": change_request.status,
            "project_id": str(change_request.project_id),
        },
    )
    db.commit()
    db.refresh(change_request)

    return {
        "message": "Change request created successfully",
        "id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "version": change_request.version,
        "project_id": str(change_request.project_id),
        "owner_id": str(change_request.owner_id),
    }


@router.post("/{change_request_id}/submit")
def submit_change_request(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db),
):
    # Find Change Request
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    # Verify ownership
    if change_request.owner_id != current_user.id:
        raise HTTPException(
            status_code=403, detail="You can submit only your own Change Requests"
        )

    # Only DRAFT requests can be submitted
    if change_request.status not in ["DRAFT", "REVIEW_REJECTED"]:
        raise HTTPException(
            status_code=400,
            detail="Only DRAFT or REVIEW_REJECTED Change Requests can be submitted",
        )

    # Verify project is active
    project = (
        db.query(Project)
        .filter(Project.id == change_request.project_id, Project.is_active == True)
        .first()
    )

    if not project:
        raise HTTPException(status_code=400, detail="Project is inactive")

    change_request.status = "SUBMITTED"

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="SUBMIT",
        entity_type="CHANGE_REQUEST",
        entity_id=change_request.id,
        details={
            "title": change_request.title,
            "previous_status": "DRAFT or REVIEW_REJECTED",
            "new_status": change_request.status,
        },
    )

    db.commit()
    db.refresh(change_request)

    return {
        "message": "Change Request submitted successfully",
        "id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "owner_id": str(change_request.owner_id),
    }


# With resource_type="auto", Cloudinary stores PDFs/PostScript as "image"
# and audio files as "video"; everything else (docs, zip, txt, ...) is "raw".
CLOUDINARY_IMAGE_DOCUMENT_TYPES = {"application/pdf", "application/postscript"}


def get_cloudinary_resource_type(content_type: str | None) -> str:
    content_type = (content_type or "").lower()

    if content_type.startswith("image/") or content_type in CLOUDINARY_IMAGE_DOCUMENT_TYPES:
        return "image"

    if content_type.startswith(("video/", "audio/")):
        return "video"

    return "raw"


def build_attachment_file_url(attachment: Attachment) -> str:
    resource_type = get_cloudinary_resource_type(attachment.content_type)

    # Raw public_ids already include the file extension; image/video ones don't.
    file_format = None
    if resource_type != "raw":
        extension = os.path.splitext(attachment.original_name or "")[1]
        file_format = extension.lstrip(".").lower() or None

    file_url, _ = cloudinary.utils.cloudinary_url(
        attachment.stored_name,
        resource_type=resource_type,
        type="upload",
        format=file_format,
        secure=True,
    )

    return file_url


@router.get("/my-requests")
def get_my_change_requests(
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db),
):
    change_requests = (
        db.query(ChangeRequest)
        .filter(ChangeRequest.owner_id == current_user.id)
        .order_by(ChangeRequest.requested_date.desc())
        .all()
    )

    result = []

    for cr in change_requests:

        attachments = (
            db.query(Attachment)
            .filter(Attachment.change_request_id == cr.id)
            .order_by(Attachment.created_at.desc())
            .all()
        )

        result.append(
            {
                "id": str(cr.id),
                "title": cr.title,
                "status": cr.status,
                "version": cr.version,
                "description": cr.description,
                "justification": cr.justification,
                "implementation_details": cr.implementation_details,
                "rollback_plan": cr.rollback_plan,
                "change_type": cr.change_type,
                "environment": cr.environment,
                "risk_level": cr.risk_level,
                "requested_date": cr.requested_date,
                "security_review_required": cr.security_review_required,
                "required_approvals": cr.required_approvals,
                "project_id": str(cr.project_id),
                "owner_id": str(cr.owner_id),
                "total_attachments": len(attachments),
                "attachments": [
                    {
                        "attachment_id": str(item.id),
                        "original_name": item.original_name,
                        "stored_name": item.stored_name,
                        "content_type": item.content_type,
                        "file_size": item.file_size,
                        "purpose": item.purpose,
                        "resource_type": get_cloudinary_resource_type(
                            item.content_type
                        ),
                        "file_url": build_attachment_file_url(item),
                        "created_at": item.created_at,
                    }
                    for item in attachments
                ],
            }
        )

    return {
        "total": len(result),
        "change_requests": result,
    }


@router.get("/review/pending")
def get_pending_change_requests(
    current_user: User = Depends(require_roles("REVIEWER")),
    db: Session = Depends(get_db),
):
    # Find projects assigned to this reviewer
    projects = (
        db.query(Project)
        .filter(
            Project.reviewer_id == current_user.id,
            Project.is_active == True,
        )
        .all()
    )

    project_ids = [project.id for project in projects]

    if not project_ids:
        return {
            "total": 0,
            "change_requests": [],
        }

    # Get submitted Change Requests with Project and User details
    change_requests = (
        db.query(
            ChangeRequest,
            Project.name.label("project_name"),
            User.name.label("owner_name"),
        )
        .join(
            Project,
            ChangeRequest.project_id == Project.id,
        )
        .join(
            User,
            ChangeRequest.owner_id == User.id,
        )
        .filter(
            ChangeRequest.project_id.in_(project_ids),
            ChangeRequest.status == "SUBMITTED",
        )
        .order_by(ChangeRequest.requested_date.asc())
        .all()
    )

    result = []

    for cr, project_name, owner_name in change_requests:

        # Get attachments for this Change Request
        attachments = (
            db.query(Attachment)
            .filter(
                Attachment.change_request_id == cr.id
            )
            .order_by(Attachment.created_at.desc())
            .all()
        )

        result.append(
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
                "project_name": project_name,

                "owner_id": str(cr.owner_id),
                "owner_name": owner_name,

                "status": cr.status,

                # Attachment information
                "total_attachments": len(attachments),

                "attachments": [
                    {
                        "attachment_id": str(item.id),
                        "original_name": item.original_name,
                        "stored_name": item.stored_name,
                        "content_type": item.content_type,
                        "file_size": item.file_size,
                        "purpose": item.purpose,
                        "resource_type": get_cloudinary_resource_type(
                            item.content_type
                        ),
                        "file_url": build_attachment_file_url(item),
                        "created_at": item.created_at,
                    }
                    for item in attachments
                ],
            }
        )

    return {
        "total": len(result),
        "change_requests": result,
    }

@router.get("/review/approved")
def get_approved_change_requests(
    current_user: User = Depends(require_roles("REVIEWER")),
    db: Session = Depends(get_db),
):
    # Find active projects assigned to this reviewer
    projects = (
        db.query(Project)
        .filter(
            Project.reviewer_id == current_user.id,
            Project.is_active == True,
        )
        .all()
    )

    project_ids = [project.id for project in projects]

    if not project_ids:
        return {
            "total": 0,
            "change_requests": [],
        }

    # Get reviewer-approved Change Requests with project and developer names
    change_requests = (
        db.query(
            ChangeRequest,
            Project.name.label("project_name"),
            User.name.label("owner_name"),
        )
        .join(
            Project,
            ChangeRequest.project_id == Project.id,
        )
        .join(
            User,
            ChangeRequest.owner_id == User.id,
        )
        .filter(
            ChangeRequest.project_id.in_(project_ids),
            ChangeRequest.status == "REVIEW_APPROVED",
        )
        .order_by(ChangeRequest.requested_date.desc())
        .all()
    )

    result = []

    for cr, project_name, owner_name in change_requests:

        # Get attachments for this Change Request
        attachments = (
            db.query(Attachment)
            .filter(
                Attachment.change_request_id == cr.id
            )
            .order_by(Attachment.created_at.desc())
            .all()
        )

        result.append(
            {
                "id": str(cr.id),
                "title": cr.title,
                "description": cr.description,
                "justification": cr.justification,
                "change_type": cr.change_type,
                "environment": cr.environment,
                "risk_level": cr.risk_level,
                "version": cr.version,
                "requested_date": cr.requested_date,
                "security_review_required": cr.security_review_required,
                "required_approvals": cr.required_approvals,

                "project_id": str(cr.project_id),
                "project_name": project_name,

                "owner_id": str(cr.owner_id),
                "owner_name": owner_name,

                "status": cr.status,

                # Attachment information
                "total_attachments": len(attachments),

                "attachments": [
                    {
                        "attachment_id": str(item.id),
                        "original_name": item.original_name,
                        "stored_name": item.stored_name,
                        "content_type": item.content_type,
                        "file_size": item.file_size,
                        "purpose": item.purpose,
                        "resource_type": get_cloudinary_resource_type(
                            item.content_type
                        ),
                        "file_url": build_attachment_file_url(item),
                        "created_at": item.created_at,
                    }
                    for item in attachments
                ],
            }
        )

    return {
        "total": len(result),
        "change_requests": result,
    }


@router.get("/review/{change_request_id}")
def get_change_request_details(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("REVIEWER")),
    db: Session = Depends(get_db),
):
    # Find Change Request
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    # Verify reviewer is assigned to this project
    project = (
        db.query(Project)
        .filter(
            Project.id == change_request.project_id,
            Project.reviewer_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not project:
        raise HTTPException(
            status_code=403, detail="You are not assigned as reviewer for this project"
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
        "owner_id": str(change_request.owner_id),
    }


@router.post("/{change_request_id}/review")
def submit_review(
    change_request_id: UUID,
    payload: ReviewCreate,
    current_user: User = Depends(require_roles("REVIEWER")),
    db: Session = Depends(get_db),
):
    # Find Change Request
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    # Verify reviewer assignment
    project = (
        db.query(Project)
        .filter(
            Project.id == change_request.project_id,
            Project.reviewer_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not project:
        raise HTTPException(
            status_code=403, detail="You are not assigned as reviewer for this project"
        )

    # Only submitted requests can be reviewed
    if change_request.status != "SUBMITTED":
        raise HTTPException(
            status_code=400, detail="Only SUBMITTED Change Requests can be reviewed"
        )

    # Validate review decision
    if payload.decision not in ["APPROVED", "REJECTED"]:
        raise HTTPException(
            status_code=400, detail="Decision must be APPROVED or REJECTED"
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
        data_exposure=payload.data_exposure,
    )

    db.add(review)

    # Validate rejection reason
    if payload.decision == "REJECTED":
        if not payload.comment or not payload.comment.strip():
            raise HTTPException(status_code=400, detail="Rejection reason is required")

    # Update Change Request status
    if payload.decision == "APPROVED":
        change_request.status = "REVIEW_APPROVED"
    else:
        change_request.status = "REVIEW_REJECTED"

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="REVIEW",
        entity_type="CHANGE_REQUEST",
        entity_id=change_request.id,
        details={
            "title": change_request.title,
            "decision": payload.decision,
            "comment": payload.comment,
            "new_status": change_request.status,
        },
    )

    db.commit()
    db.refresh(review)

    return {
        "message": "Review submitted successfully",
        "review_id": str(review.id),
        "change_request_id": str(change_request.id),
        "decision": review.decision,
        "status": change_request.status,
        "reviewer_id": str(review.reviewer_id),
    }


@router.get("/{change_request_id}/feedback")
def get_review_feedback(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db),
):
    # Find Change Request
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    # Verify ownership
    if change_request.owner_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="You can view feedback only for your own Change Requests",
        )

    # Get review records
    reviews = (
        db.query(Review)
        .filter(Review.change_request_id == change_request_id)
        .order_by(Review.created_at.desc())
        .all()
    )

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
                "created_at": review.created_at,
            }
            for review in reviews
        ],
    }


@router.put("/{change_request_id}/edit")
def edit_rejected_change_request(
    change_request_id: UUID,
    payload: ChangeRequestUpdate,
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db),
):
    # Find Change Request
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    # Verify ownership
    if change_request.owner_id != current_user.id:
        raise HTTPException(
            status_code=403, detail="You can edit only your own Change Requests"
        )

    # Only rejected requests can be edited
    if change_request.status != "REVIEW_REJECTED":
        raise HTTPException(
            status_code=400, detail="Only REJECTED Change Requests can be edited"
        )

    # Preserve previous version
    previous_version = ChangeRequestVersion(
        change_request_id=change_request.id,
        version_number=change_request.version,
        changed_by=current_user.id,
        change_reason="Reviewer feedback: "
        + (payload.justification or "Change Request updated"),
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

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="UPDATE",
        entity_type="CHANGE_REQUEST",
        entity_id=change_request.id,
        details={
            "title": change_request.title,
            "version": change_request.version,
            "status": change_request.status,
            "change_reason": previous_version.change_reason,
        },
    )

    db.commit()
    db.refresh(change_request)

    return {
        "message": "Change Request updated successfully",
        "id": str(change_request.id),
        "title": change_request.title,
        "status": change_request.status,
        "version": change_request.version,
    }


@router.get("/{change_request_id}/versions")
def get_change_request_versions(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db),
):
    # Find Change Request
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    # Verify ownership
    if change_request.owner_id != current_user.id:
        raise HTTPException(
            status_code=403, detail="You can view only your own Change Request versions"
        )

    # Get version history
    versions = (
        db.query(ChangeRequestVersion)
        .filter(ChangeRequestVersion.change_request_id == change_request_id)
        .order_by(ChangeRequestVersion.version_number.asc())
        .all()
    )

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
                "created_at": version.created_at,
            }
            for version in versions
        ],
    }



@router.get("/approval/pending")
def get_pending_approval_requests(
    current_user: User = Depends(require_roles("APPROVER")),
    db: Session = Depends(get_db),
):
    # Find active projects assigned to this approver
    projects = (
        db.query(Project)
        .filter(
            Project.approver_id == current_user.id,
            Project.is_active == True,
        )
        .all()
    )

    project_ids = [project.id for project in projects]

    if not project_ids:
        return {
            "total": 0,
            "change_requests": [],
        }

    # Get reviewer-approved requests with project and developer names
    change_requests = (
        db.query(
            ChangeRequest,
            Project.name.label("project_name"),
            User.name.label("owner_name"),
        )
        .join(
            Project,
            ChangeRequest.project_id == Project.id,
        )
        .join(
            User,
            ChangeRequest.owner_id == User.id,
        )
        .filter(
            ChangeRequest.project_id.in_(project_ids),
            ChangeRequest.status == "REVIEW_APPROVED",
        )
        .order_by(ChangeRequest.requested_date.asc())
        .all()
    )

    result = []

    for cr, project_name, owner_name in change_requests:

        # Find the latest approved reviewer record
        reviewer_record = (
            db.query(
                Review,
                User.name.label("reviewer_name"),
            )
            .join(
                User,
                Review.reviewer_id == User.id,
            )
            .filter(
                Review.change_request_id == cr.id,
                Review.decision == "APPROVED",
            )
            .order_by(Review.created_at.desc())
            .first()
        )

        reviewer_name = (
            reviewer_record[1]
            if reviewer_record
            else "Reviewer name unavailable"
        )

        # Get attachments for this Change Request
        attachments = (
            db.query(Attachment)
            .filter(
                Attachment.change_request_id == cr.id,
            )
            .order_by(Attachment.created_at.desc())
            .all()
        )

        result.append(
            {
                "id": str(cr.id),
                "title": cr.title,
                "description": cr.description,
                "justification": cr.justification,
                "implementation_details": cr.implementation_details,
                "rollback_plan": cr.rollback_plan,
                "change_type": cr.change_type,
                "environment": cr.environment,
                "risk_level": cr.risk_level,
                "version": cr.version,
                "requested_date": cr.requested_date,
                "security_review_required": cr.security_review_required,
                "required_approvals": cr.required_approvals,

                # Project details
                "project_id": str(cr.project_id),
                "project_name": project_name,

                # Developer details
                "owner_id": str(cr.owner_id),
                "owner_name": owner_name,

                # Reviewer details
                "reviewer_name": reviewer_name,

                "status": cr.status,

                # Attachment information
                "total_attachments": len(attachments),

                "attachments": [
                    {
                        "attachment_id": str(item.id),
                        "original_name": item.original_name,
                        "stored_name": item.stored_name,
                        "content_type": item.content_type,
                        "file_size": item.file_size,
                        "purpose": item.purpose,
                        "resource_type": get_cloudinary_resource_type(
                            item.content_type
                        ),
                        "file_url": build_attachment_file_url(item),
                        "created_at": item.created_at,
                    }
                    for item in attachments
                ],
            }
        )

    return {
        "total": len(result),
        "change_requests": result,
    }


@router.post("/{change_request_id}/approve")
def submit_approval(
    change_request_id: UUID,
    payload: ApprovalCreate,
    current_user: User = Depends(require_roles("APPROVER")),
    db: Session = Depends(get_db),
):
    # Find Change Request
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    # Verify approver assignment
    project = (
        db.query(Project)
        .filter(
            Project.id == change_request.project_id,
            Project.approver_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not project:
        raise HTTPException(
            status_code=403, detail="You are not assigned as approver for this project"
        )

    # Only reviewer-approved requests can be approved
    if change_request.status != "REVIEW_APPROVED":
        raise HTTPException(
            status_code=400,
            detail="Only REVIEW_APPROVED Change Requests can be approved",
        )

    # Validate decision
    if payload.decision not in ["APPROVED", "REJECTED"]:
        raise HTTPException(
            status_code=400, detail="Decision must be APPROVED or REJECTED"
        )

    # Rejection reason is mandatory
    if payload.decision == "REJECTED":
        if not payload.comment or not payload.comment.strip():
            raise HTTPException(status_code=400, detail="Rejection reason is required")

    # Find approval round
    previous_approvals = (
        db.query(Approval)
        .filter(Approval.change_request_id == change_request.id)
        .count()
    )

    approval = Approval(
        change_request_id=change_request.id,
        approver_id=current_user.id,
        approval_round=previous_approvals + 1,
        decision=payload.decision,
        comment=payload.comment,
    )

    db.add(approval)

    # Update Change Request status
    if payload.decision == "APPROVED":
        change_request.status = "APPROVED"
    else:
        change_request.status = "APPROVAL_REJECTED"

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="APPROVAL",
        entity_type="CHANGE_REQUEST",
        entity_id=change_request.id,
        details={
            "title": change_request.title,
            "decision": payload.decision,
            "comment": payload.comment,
            "approval_round": approval.approval_round,
            "new_status": change_request.status,
        },
    )

    db.commit()
    db.refresh(approval)

    return {
        "message": "Approval submitted successfully",
        "approval_id": str(approval.id),
        "change_request_id": str(change_request.id),
        "decision": approval.decision,
        "approval_round": approval.approval_round,
        "status": change_request.status,
        "approver_id": str(approval.approver_id),
    }


@router.get("/{change_request_id}/approvals")
def get_approval_history(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("APPROVER")),
    db: Session = Depends(get_db),
):
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    project = (
        db.query(Project)
        .filter(
            Project.id == change_request.project_id,
            Project.approver_id == current_user.id,
        )
        .first()
    )

    if not project:
        raise HTTPException(
            status_code=403, detail="You are not assigned as approver for this project"
        )

    approvals = (
        db.query(Approval)
        .filter(Approval.change_request_id == change_request_id)
        .order_by(Approval.approval_round.asc())
        .all()
    )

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
                "created_at": a.created_at,
            }
            for a in approvals
        ],
    }


@router.get("/deployment/pending")
def get_pending_deployments(
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
    db: Session = Depends(get_db),
):
    # Find projects assigned to this Release Manager
    projects = (
        db.query(Project)
        .filter(
            Project.release_manager_id == current_user.id, Project.is_active == True
        )
        .all()
    )

    project_ids = [project.id for project in projects]

    if not project_ids:
        return {"total": 0, "change_requests": []}

    # Get fully approved Change Requests
    approved_requests = (
        db.query(ChangeRequest)
        .filter(
            ChangeRequest.project_id.in_(project_ids),
            ChangeRequest.status == "APPROVED",
        )
        .order_by(ChangeRequest.requested_date.asc())
        .all()
    )

    return {
        "total": len(approved_requests),
        "change_requests": [
            {
                "id": str(cr.id),
                "title": cr.title,
                "description": cr.description,
                "environment": cr.environment,
                "risk_level": cr.risk_level,
                "version": cr.version,
                "project_id": str(cr.project_id),
                "owner_id": str(cr.owner_id),
                "status": cr.status,
            }
            for cr in approved_requests
        ],
    }


@router.post("/{change_request_id}/deployments", status_code=201)
def schedule_deployment(
    change_request_id: UUID,
    deployment_data: DeploymentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
):
    project = (
        db.query(Project)
        .filter(
            Project.id
            == db.query(ChangeRequest.project_id)
            .filter(ChangeRequest.id == change_request_id)
            .scalar_subquery(),
            Project.release_manager_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not project:
        raise HTTPException(
            status_code=404,
            detail="Change request not found or project not assigned to you",
        )

    change_request = (
        db.query(ChangeRequest)
        .filter(
            ChangeRequest.id == change_request_id,
            ChangeRequest.project_id == project.id,
        )
        .first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change request not found")

    if change_request.status != "APPROVED":
        raise HTTPException(
            status_code=400,
            detail="Only approved change requests can be scheduled for deployment",
        )

    if deployment_data.start_at <= datetime.utcnow():
        raise HTTPException(
            status_code=400, detail="Deployment start time must be in the future"
        )

    deployment = Deployment(
        id=uuid.uuid4(),
        change_request_id=change_request.id,
        project_id=project.id,
        deployer_id=current_user.id,
        environment=deployment_data.environment,
        status="SCHEDULED",
        start_at=deployment_data.start_at,
        notes=deployment_data.notes,
    )

    db.add(deployment)

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="DEPLOYMENT_SCHEDULE",
        entity_type="DEPLOYMENT",
        entity_id=deployment.id,
        details={
            "change_request_id": str(change_request.id),
            "title": change_request.title,
            "environment": deployment.environment,
            "status": deployment.status,
            "start_at": deployment.start_at.isoformat(),
        },
    )

    db.commit()
    db.refresh(deployment)

    return {
        "message": "Deployment scheduled successfully",
        "deployment": {
            "id": str(deployment.id),
            "change_request_id": str(deployment.change_request_id),
            "project_id": str(deployment.project_id),
            "deployer_id": str(deployment.deployer_id),
            "environment": deployment.environment,
            "status": deployment.status,
            "start_at": deployment.start_at,
            "notes": deployment.notes,
        },
    }


@router.get("/{change_request_id}/deployments")
def get_deployments(
    change_request_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
):
    project = (
        db.query(Project)
        .filter(
            Project.release_manager_id == current_user.id, Project.is_active == True
        )
        .join(ChangeRequest, ChangeRequest.project_id == Project.id)
        .filter(ChangeRequest.id == change_request_id)
        .first()
    )

    if not project:
        raise HTTPException(
            status_code=404,
            detail="Change request not found or project not assigned to you",
        )

    deployments = (
        db.query(Deployment)
        .filter(Deployment.change_request_id == change_request_id)
        .order_by(Deployment.start_at.desc())
        .all()
    )

    return {
        "change_request_id": str(change_request_id),
        "total_deployments": len(deployments),
        "deployments": [
            {
                "id": str(item.id),
                "environment": item.environment,
                "status": item.status,
                "start_at": item.start_at,
                "end_at": item.end_at,
                "notes": item.notes,
                "rolled_back": item.rolled_back,
            }
            for item in deployments
        ],
    }


@router.post("/deployments/{deployment_id}/start")
def start_deployment(
    deployment_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
):
    deployment = (
        db.query(Deployment)
        .join(Project, Deployment.project_id == Project.id)
        .filter(
            Deployment.id == deployment_id,
            Project.release_manager_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not deployment:
        raise HTTPException(
            status_code=404, detail="Deployment not found or not assigned to you"
        )

    if deployment.status != "SCHEDULED":
        raise HTTPException(
            status_code=400, detail="Only scheduled deployments can be started"
        )

    deployment.status = "IN_PROGRESS"

    db.add(
        DeploymentLog(
            deployment_id=deployment.id,
            actor_id=current_user.id,
            step="DEPLOYMENT_STARTED",
            message="Deployment execution started by Release Manager.",
        )
    )

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="DEPLOYMENT_START",
        entity_type="DEPLOYMENT",
        entity_id=deployment.id,
        details={
            "change_request_id": str(deployment.change_request_id),
            "environment": deployment.environment,
            "previous_status": "SCHEDULED",
            "new_status": deployment.status,
        },
    )

    db.commit()
    db.refresh(deployment)

    return {
        "message": "Deployment started successfully",
        "deployment_id": str(deployment.id),
        "status": deployment.status,
    }


@router.post("/deployments/{deployment_id}/complete")
def complete_deployment(
    deployment_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
):
    deployment = (
        db.query(Deployment)
        .join(Project, Deployment.project_id == Project.id)
        .filter(
            Deployment.id == deployment_id,
            Project.release_manager_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not deployment:
        raise HTTPException(
            status_code=404, detail="Deployment not found or not assigned to you"
        )

    if deployment.status != "IN_PROGRESS":
        raise HTTPException(
            status_code=400, detail="Only in-progress deployments can be completed"
        )

    deployment.status = "COMPLETED"
    deployment.end_at = datetime.utcnow()

    db.add(
        DeploymentLog(
            deployment_id=deployment.id,
            actor_id=current_user.id,
            step="DEPLOYMENT_COMPLETED",
            message="Deployment completed successfully by Release Manager.",
        )
    )

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="DEPLOYMENT_COMPLETE",
        entity_type="DEPLOYMENT",
        entity_id=deployment.id,
        details={
            "change_request_id": str(deployment.change_request_id),
            "environment": deployment.environment,
            "previous_status": "IN_PROGRESS",
            "new_status": deployment.status,
            "end_at": deployment.end_at.isoformat(),
        },
    )

    db.commit()
    db.refresh(deployment)

    return {
        "message": "Deployment completed successfully",
        "deployment_id": str(deployment.id),
        "status": deployment.status,
        "end_at": deployment.end_at,
    }


@router.post("/deployments/{deployment_id}/rollback")
def rollback_deployment(
    deployment_id: UUID,
    rollback_data: DeploymentRollback,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
):
    deployment = (
        db.query(Deployment)
        .join(Project, Deployment.project_id == Project.id)
        .filter(
            Deployment.id == deployment_id,
            Project.release_manager_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not deployment:
        raise HTTPException(
            status_code=404, detail="Deployment not found or not assigned to you"
        )

    if deployment.status != "COMPLETED":
        raise HTTPException(
            status_code=400, detail="Only completed deployments can be rolled back"
        )

    deployment.status = "ROLLED_BACK"
    deployment.rolled_back = True
    deployment.rollback_reason = rollback_data.rollback_reason

    db.add(
        DeploymentLog(
            deployment_id=deployment.id,
            actor_id=current_user.id,
            step="DEPLOYMENT_ROLLED_BACK",
            message=f"Deployment rolled back: {rollback_data.rollback_reason}",
        )
    )

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="DEPLOYMENT_ROLLBACK",
        entity_type="DEPLOYMENT",
        entity_id=deployment.id,
        details={
            "change_request_id": str(deployment.change_request_id),
            "environment": deployment.environment,
            "previous_status": "COMPLETED",
            "new_status": deployment.status,
            "rolled_back": deployment.rolled_back,
            "rollback_reason": deployment.rollback_reason,
        },
    )

    db.commit()
    db.refresh(deployment)

    return {
        "message": "Deployment rolled back successfully",
        "deployment_id": str(deployment.id),
        "status": deployment.status,
        "rolled_back": deployment.rolled_back,
        "rollback_reason": deployment.rollback_reason,
    }


@router.post("/deployments/{deployment_id}/logs", status_code=201)
def create_deployment_log(
    deployment_id: UUID,
    log_data: DeploymentLogCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
):
    deployment = (
        db.query(Deployment)
        .join(Project, Deployment.project_id == Project.id)
        .filter(
            Deployment.id == deployment_id,
            Project.release_manager_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not deployment:
        raise HTTPException(
            status_code=404, detail="Deployment not found or not assigned to you"
        )

    log = DeploymentLog(
        id=uuid.uuid4(),
        deployment_id=deployment.id,
        actor_id=current_user.id,
        step=log_data.step,
        message=log_data.message,
    )

    db.add(log)

    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="DEPLOYMENT_LOG_CREATE",
        entity_type="DEPLOYMENT_LOG",
        entity_id=log.id,
        details={
            "deployment_id": str(deployment.id),
            "step": log.step,
            "message": log.message,
        },
    )
    db.commit()
    db.refresh(log)

    return {
        "message": "Deployment log created successfully",
        "log": {
            "id": str(log.id),
            "deployment_id": str(log.deployment_id),
            "actor_id": str(log.actor_id),
            "step": log.step,
            "message": log.message,
            "created_at": log.created_at,
        },
    }


@router.get("/deployments/{deployment_id}/logs")
def get_deployment_logs(
    deployment_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
):
    deployment = (
        db.query(Deployment)
        .join(Project, Deployment.project_id == Project.id)
        .filter(
            Deployment.id == deployment_id,
            Project.release_manager_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not deployment:
        raise HTTPException(
            status_code=404, detail="Deployment not found or not assigned to you"
        )

    logs = (
        db.query(DeploymentLog)
        .filter(DeploymentLog.deployment_id == deployment_id)
        .order_by(DeploymentLog.created_at.desc())
        .all()
    )

    return {
        "deployment_id": str(deployment_id),
        "total_logs": len(logs),
        "logs": [
            {
                "id": str(log.id),
                "actor_id": str(log.actor_id),
                "step": log.step,
                "message": log.message,
                "created_at": log.created_at,
            }
            for log in logs
        ],
    }


@router.post("/deployments/{deployment_id}/fail")
def fail_deployment(
    deployment_id: UUID,
    data: DeploymentFailure,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("RELEASE_MANAGER")),
):
    deployment = (
        db.query(Deployment)
        .join(Project, Deployment.project_id == Project.id)
        .filter(
            Deployment.id == deployment_id,
            Project.release_manager_id == current_user.id,
            Project.is_active == True,
        )
        .first()
    )

    if not deployment:
        raise HTTPException(
            status_code=404, detail="Deployment not found or not assigned to you"
        )

    if deployment.status != "IN_PROGRESS":
        raise HTTPException(
            status_code=400,
            detail="Only in-progress deployments can be marked as failed",
        )

    deployment.status = "FAILED"
    deployment.failure_reason = data.failure_reason
    deployment.incident_ref = data.incident_ref
    deployment.end_at = datetime.utcnow()

    log = DeploymentLog(
        deployment_id=deployment.id,
        actor_id=current_user.id,
        step="DEPLOYMENT_FAILED",
        message=f"Deployment failed: {data.failure_reason}",
    )

    db.add(log)
    create_audit_log(
        db=db,
        actor_id=current_user.id,
        action="DEPLOYMENT_FAILURE",
        entity_type="DEPLOYMENT",
        entity_id=deployment.id,
        details={
            "change_request_id": str(deployment.change_request_id),
            "environment": deployment.environment,
            "previous_status": "IN_PROGRESS",
            "new_status": deployment.status,
            "failure_reason": deployment.failure_reason,
            "incident_ref": deployment.incident_ref,
        },
    )
    db.commit()
    db.refresh(deployment)
    db.refresh(log)

    return {
        "message": "Deployment marked as failed",
        "deployment_id": str(deployment.id),
        "status": deployment.status,
        "failure_reason": deployment.failure_reason,
        "incident_ref": deployment.incident_ref,
    }


@router.get("/audit-logs")
def get_audit_logs(
    db: Session = Depends(get_db), current_user: User = Depends(require_roles("ADMIN"))
):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).all()

    return {
        "total_logs": len(logs),
        "audit_logs": [
            {
                "id": str(log.id),
                "actor_id": str(log.actor_id),
                "action": log.action,
                "entity_type": log.entity_type,
                "entity_id": str(log.entity_id),
                "details": log.details,
                "request_id": str(log.request_id) if log.request_id else None,
                "ip_address": log.ip_address,
                "user_agent": log.user_agent,
                "created_at": log.created_at,
            }
            for log in logs
        ],
    }
