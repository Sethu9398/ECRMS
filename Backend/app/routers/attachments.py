from __future__ import annotations
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from uuid import UUID

from app.db.session import get_db
from app.models.users import User
from app.models.change_requests import ChangeRequest
from app.models.project_members import ProjectMember
from app.models.attachments import Attachment
from app.core.permissions import require_roles
from app.services.file_upload import upload_file
from app.models.change_request_versions import ChangeRequestVersion
from app.services.audit_log import create_audit_log

router = APIRouter(prefix="/attachments", tags=["Attachments"])


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_attachment(
    change_request_id: str = Form(...),
    purpose: str = Form(...),
    files: list[UploadFile] = File(...),
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db),
):
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    membership = (
        db.query(ProjectMember)
        .filter(
            ProjectMember.project_id == change_request.project_id,
            ProjectMember.user_id == current_user.id,
        )
        .first()
    )

    if not membership:
        raise HTTPException(
            status_code=403, detail="You are not assigned to this project"
        )

    if not files:
        raise HTTPException(status_code=400, detail="At least one file is required")

    uploaded_attachments = []

    try:
        for file in files:
            result = await upload_file(file)

            attachment = Attachment(
                change_request_id=change_request.id,
                change_request_version_id=None,
                uploader_id=current_user.id,
                original_name=file.filename or "unknown",
                stored_name=result["public_id"],
                content_type=file.content_type or "application/octet-stream",
                file_size=result["bytes"],
                purpose=purpose,
            )

            db.add(attachment)
            db.flush()

            uploaded_attachments.append(
                {
                    "original_name": file.filename,
                    "attachment_id": str(attachment.id),
                    "stored_name": result["public_id"],
                    "file_size": result["bytes"],
                    "file_url": result["secure_url"],
                }
            )

            for item in uploaded_attachments:
                create_audit_log(
                    db=db,
                    actor_id=current_user.id,
                    action="UPLOAD",
                    entity_type="ATTACHMENT",
                    entity_id=UUID(item["attachment_id"]),
                    details={
                        "change_request_id": str(change_request.id),
                        "original_name": item["original_name"],
                        "stored_name": item["stored_name"],
                        "file_size": item["file_size"],
                        "purpose": purpose,
                    },
                )

        db.commit()

        return {
            "message": "Files uploaded successfully",
            "change_request_id": str(change_request.id),
            "total_files": len(uploaded_attachments),
            "attachments": uploaded_attachments,
        }

    except Exception as e:
        db.rollback()
        print("MULTIPLE FILE UPLOAD ERROR:", repr(e))

        raise HTTPException(
            status_code=500, detail="Unable to upload and save attachments"
        ) from e

    finally:
        for file in files:
            await file.close()


@router.get("/{change_request_id}")
def get_attachments(
    change_request_id: UUID,
    current_user: User = Depends(require_roles("DEVELOPER")),
    db: Session = Depends(get_db),
):
    change_request = (
        db.query(ChangeRequest).filter(ChangeRequest.id == change_request_id).first()
    )

    if not change_request:
        raise HTTPException(status_code=404, detail="Change Request not found")

    membership = (
        db.query(ProjectMember)
        .filter(
            ProjectMember.project_id == change_request.project_id,
            ProjectMember.user_id == current_user.id,
        )
        .first()
    )

    if not membership:
        raise HTTPException(
            status_code=403, detail="You are not assigned to this project"
        )

    attachments = (
        db.query(Attachment)
        .filter(Attachment.change_request_id == change_request_id)
        .order_by(Attachment.created_at.desc())
        .all()
    )

    return {
        "change_request_id": str(change_request_id),
        "total_files": len(attachments),
        "attachments": [
            {
                "attachment_id": str(item.id),
                "original_name": item.original_name,
                "stored_name": item.stored_name,
                "content_type": item.content_type,
                "file_size": item.file_size,
                "purpose": item.purpose,
                "created_at": item.created_at,
            }
            for item in attachments
        ],
    }
