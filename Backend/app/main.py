
from fastapi import FastAPI, HTTPException
from sqlalchemy import Engine, text
from sqlalchemy.exc import SQLAlchemyError
from app.db.database import engine
from app.routers.health import router as health_router
from app.routers.roles import router as roles_router
from app.routers.auth import router as auth_router
from app.routers.change_requests import router as change_requests_router
from app.routers.projects import router as projects_router
from app.routers.attachments import router as attachments_router
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="ECRMS API",
    description="Enterprise Change Request Management System",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router)
app.include_router(roles_router)
app.include_router(auth_router)
app.include_router(change_requests_router)
app.include_router(projects_router)
app.include_router(attachments_router)

# Automatic Database Connection Check
try:
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))

    print("SQL Server connected successfully!")
    print("ECRMS Database is ready.")

except SQLAlchemyError as e:
    print("SQL Server connection failed!")
    print(f"Error: {e}")

    raise RuntimeError(
        "ECRMS Backend cannot start without database connection."
    ) from e


@app.get("/")
def root():
    return {
        "message": "Welcome to ECRMS Backend",
        "status": "Running"
    }



