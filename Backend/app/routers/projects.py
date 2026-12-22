from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from uuid import UUID

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.projects import Project
from app.models.project_members import ProjectMember
from app.models.users import User
from app.models.roles import Role
from app.models.user_roles import UserRole
from app.schemas.projects import (
    ProjectCreate,
    ProjectDetailsResponse,
    MyProjectDetailsResponse,
    ProjectUpdate,
)
from app.core.permissions import require_roles

router = APIRouter(prefix="/projects", tags=["Projects"])


def validate_user_role(db: Session, user_id, required_role: str):
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()

    if not user:
        raise HTTPException(
            status_code=400, detail=f"User {user_id} not found or inactive"
        )

    role_exists = (
        db.query(UserRole)
        .join(Role, UserRole.role_id == Role.id)
        .filter(UserRole.user_id == user_id, Role.code == required_role)
        .first()
    )

    if not role_exists:
        raise HTTPException(
            status_code=400, detail=f"User {user_id} does not have {required_role} role"
        )


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    # Validate Reviewer
    validate_user_role(db, payload.reviewer_id, "REVIEWER")

    # Validate Approver
    validate_user_role(db, payload.approver_id, "APPROVER")

    # Validate Release Manager
    validate_user_role(db, payload.release_manager_id, "RELEASE_MANAGER")

    # Validate Developers
    developer_ids = set(payload.developer_ids)

    if len(developer_ids) != len(payload.developer_ids):
        raise HTTPException(
            status_code=400, detail="Duplicate Developer IDs are not allowed"
        )

    for developer_id in developer_ids:
        validate_user_role(db, developer_id, "DEVELOPER")

    try:
        project = Project(
            name=payload.name,
            created_by=current_user.id,
            reviewer_id=payload.reviewer_id,
            approver_id=payload.approver_id,
            release_manager_id=payload.release_manager_id,
        )

        db.add(project)
        db.flush()

        for developer_id in developer_ids:
            member = ProjectMember(
                project_id=project.id, user_id=developer_id, assigned_by=current_user.id
            )
            db.add(member)

        db.commit()
        db.refresh(project)

        return {
            "message": "Project created and team assigned successfully",
            "project_id": str(project.id),
            "name": project.name,
            "developer_ids": [str(developer_id) for developer_id in developer_ids],
            "reviewer_id": str(project.reviewer_id),
            "approver_id": str(project.approver_id),
            "release_manager_id": str(project.release_manager_id),
            "created_by": str(project.created_by),
            "is_active": project.is_active,
        }

    except Exception:
        db.rollback()
        raise


@router.patch("/{project_id}/status")
def update_project_status(
    project_id: UUID,
    is_active: bool,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    project.is_active = is_active

    db.commit()
    db.refresh(project)

    return {
        "message": "Project status updated successfully",
        "project_id": str(project.id),
        "name": project.name,
        "is_active": project.is_active,
    }


@router.get("/all", response_model=list[ProjectDetailsResponse])
def get_all_projects(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    projects = db.query(Project).order_by(Project.created_at.desc()).all()

    result = []

    for project in projects:
        developer_ids = (
            db.query(ProjectMember.user_id)
            .filter(ProjectMember.project_id == project.id)
            .all()
        )

        result.append(
            ProjectDetailsResponse(
                id=project.id,
                name=project.name,
                is_active=project.is_active,
                reviewer_id=project.reviewer_id,
                approver_id=project.approver_id,
                release_manager_id=project.release_manager_id,
                developer_ids=[row[0] for row in developer_ids],
            )
        )

    return result


@router.get("/my-projects", response_model=list[MyProjectDetailsResponse])
def get_my_projects(
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    projects = (
        db.query(Project)
        .outerjoin(ProjectMember, ProjectMember.project_id == Project.id)
        .filter(
            (ProjectMember.user_id == current_user.id)
            | (Project.reviewer_id == current_user.id)
            | (Project.approver_id == current_user.id)
            | (Project.release_manager_id == current_user.id)
        )
        .distinct()
        .order_by(Project.created_at.desc())
        .all()
    )

    result = []

    for project in projects:
        developers = (
            db.query(User)
            .join(ProjectMember, ProjectMember.user_id == User.id)
            .filter(ProjectMember.project_id == project.id)
            .all()
        )

        print("REVIEWER ID:", project.reviewer_id)

        reviewer = db.query(User).filter(User.id == project.reviewer_id).first()

        print("REVIEWER OBJECT:", reviewer)
        print("REVIEWER NAME:", reviewer.name if reviewer else None)

        approver = db.query(User).filter(User.id == project.approver_id).first()

        release_manager = (
            db.query(User).filter(User.id == project.release_manager_id).first()
        )

        result.append(
            MyProjectDetailsResponse(
                id=project.id,
                name=project.name,
                is_active=project.is_active,
                user_name=current_user.name,
                reviewer_id=project.reviewer_id,
                reviewer_name=reviewer.name if reviewer else None,
                approver_id=project.approver_id,
                approver_name=approver.name if approver else None,
                release_manager_id=project.release_manager_id,
                release_manager_name=release_manager.name if release_manager else None,
                developer_ids=[developer.id for developer in developers],
                developer_names=[developer.name for developer in developers],
            )
        )

    return result


@router.put("/{project_id}")
def update_project(
    project_id: UUID,
    payload: ProjectUpdate,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    project = db.query(Project).filter(Project.id == project_id).first()

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Validate Reviewer
    validate_user_role(db, payload.reviewer_id, "REVIEWER")

    # Validate Approver
    validate_user_role(db, payload.approver_id, "APPROVER")

    # Validate Release Manager
    validate_user_role(db, payload.release_manager_id, "RELEASE_MANAGER")

    # Validate Developers
    developer_ids = set(payload.developer_ids)

    if len(developer_ids) != len(payload.developer_ids):
        raise HTTPException(
            status_code=400, detail="Duplicate Developer IDs are not allowed"
        )

    for developer_id in developer_ids:
        validate_user_role(db, developer_id, "DEVELOPER")

    try:
        project.name = payload.name
        project.reviewer_id = payload.reviewer_id
        project.approver_id = payload.approver_id
        project.release_manager_id = payload.release_manager_id

        # Remove old developer assignments
        db.query(ProjectMember).filter(ProjectMember.project_id == project.id).delete(
            synchronize_session=False
        )

        # Add updated developer assignments
        for developer_id in developer_ids:
            member = ProjectMember(
                project_id=project.id, user_id=developer_id, assigned_by=current_user.id
            )
            db.add(member)

        db.commit()
        db.refresh(project)

        return {
            "message": "Project updated successfully",
            "project_id": str(project.id),
            "name": project.name,
            "reviewer_id": str(project.reviewer_id),
            "approver_id": str(project.approver_id),
            "release_manager_id": str(project.release_manager_id),
            "developer_ids": [str(developer_id) for developer_id in developer_ids],
            "is_active": project.is_active,
        }

    except Exception:
        db.rollback()
        raise


@router.delete("/{project_id}")
def delete_project(
    project_id: UUID,
    current_user: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    # Find project whether active or inactive
    project = db.query(Project).filter(Project.id == project_id).first()

    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Capture details before deletion; the instance is detached after commit
    deleted_project = {
        "project_id": str(project.id),
        "name": project.name,
        "is_active": project.is_active,
    }

    try:
        # Delete developer assignments
        db.query(ProjectMember).filter(ProjectMember.project_id == project.id).delete(
            synchronize_session=False
        )

        # Delete project (works for both active and inactive projects)
        db.delete(project)

        db.commit()

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Project cannot be deleted because it has linked "
                "change requests or deployments"
            ),
        )

    except Exception:
        db.rollback()
        raise

    return {
        "message": "Project deleted successfully",
        **deleted_project,
    }



@router.get("/{project_id}")
def get_project_details(
    project_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Find project by ID
    project = (
        db.query(Project)
        .filter(Project.id == project_id)
        .first()
    )

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found"
        )

    # Get Reviewer details
    reviewer = (
        db.query(User)
        .filter(User.id == project.reviewer_id)
        .first()
    )

    # Get Approver details
    approver = (
        db.query(User)
        .filter(User.id == project.approver_id)
        .first()
    )

    # Get Release Manager details
    release_manager = (
        db.query(User)
        .filter(User.id == project.release_manager_id)
        .first()
    )

    # Get Developer details
    developers = (
        db.query(User)
        .join(
            ProjectMember,
            ProjectMember.user_id == User.id
        )
        .filter(ProjectMember.project_id == project.id)
        .all()
    )

    return {
        "id": str(project.id),
        "name": project.name,
        "is_active": project.is_active,

        "reviewer": {
            "id": str(reviewer.id),
            "name": reviewer.name
        } if reviewer else None,

        "approver": {
            "id": str(approver.id),
            "name": approver.name
        } if approver else None,

        "release_manager": {
            "id": str(release_manager.id),
            "name": release_manager.name
        } if release_manager else None,

        "developers": [
            {
                "id": str(developer.id),
                "name": developer.name
            }
            for developer in developers
        ]
    }
