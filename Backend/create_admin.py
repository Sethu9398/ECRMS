
from getpass import getpass

from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.models.users import User
from app.models.roles import Role
from app.models.user_roles import UserRole
from app.core.security import hash_password


db: Session = SessionLocal()

try:
    print("=== ECRMS Initial Admin Creation ===")

    name = input("Enter admin name: ").strip()
    email = input("Enter admin email: ").strip().lower()
    password = getpass("Enter admin password: ")
    confirm_password = getpass("Confirm admin password: ")

    if not name or not email or not password:
        raise ValueError("All fields are required.")

    if password != confirm_password:
        raise ValueError("Passwords do not match.")

    if len(password) < 8:
        raise ValueError("Password must contain at least 8 characters.")

    existing_user = db.query(User).filter(
        User.email == email
    ).first()

    if existing_user:
        raise ValueError("This email is already registered.")

    admin_role = db.query(Role).filter(
        Role.code == "ADMIN"
    ).first()

    if not admin_role:
        raise ValueError("ADMIN role not found in roles table.")

    admin_user = User(
        name=name,
        email=email,
        password_hash=hash_password(password)
    )

    db.add(admin_user)
    db.flush()

    admin_assignment = UserRole(
        user_id=admin_user.id,
        role_id=admin_role.id
    )

    db.add(admin_assignment)
    db.commit()

    print("\nAdmin account created successfully!")
    print(f"Admin ID: {admin_user.id}")
    print(f"Admin Email: {admin_user.email}")

except Exception as e:
    db.rollback()
    print(f"\nAdmin creation failed: {e}")

finally:
    db.close()
