
from app.models.audit_logs import AuditLog


def create_audit_log(
    db,
    actor_id,
    action,
    entity_type,
    entity_id,
    details=None,
    request_id=None,
    ip_address=None,
    user_agent=None
):
    audit_log = AuditLog(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details,
        request_id=request_id,
        ip_address=ip_address,
        user_agent=user_agent
    )

    db.add(audit_log)
    db.flush()

    return audit_log
