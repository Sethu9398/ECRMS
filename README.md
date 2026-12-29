# ECRMS – Employee & Customer Relationship Management System

A full-stack Employee & Customer Relationship Management System built with **FastAPI, React, and Microsoft SQL Server**.

The application provides employee and customer management, role-based access control, authentication, and administrative features.

---

## 1. Project Overview

ECRMS is designed to manage employee and customer information through a centralized web application.

### Key Features

- User authentication and authorization.
- Role-based access control (RBAC).
- Employee management.
- Customer management.
- Role and permission management.
- Protected frontend routes.
- REST API integration.
- Database management using SQL Server.
- Backend automated testing using Pytest.
- Frontend component testing using Vitest.

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Frontend Language | JavaScript |
| Frontend Build Tool | Vite |
| Frontend Routing | React Router |
| Frontend Testing | Vitest |
| Backend | Python |
| Backend Framework | FastAPI |
| ORM | SQLAlchemy |
| Backend Testing | Pytest |
| Database | Microsoft SQL Server |
| API Documentation | Swagger UI |
| Containerization | Docker |
| Version Control | Git & GitHub |

---

## 3. Prerequisites

Install the following software before running the project.

| Software | Recommended Version |
|---|---|
| Python | 3.11 or later |
| Node.js | 20 LTS or later |
| npm | Compatible with Node.js |
| Microsoft SQL Server | 2019 or later |
| SQL Server Management Studio | Latest |
| Git | Latest |
| Docker Desktop | Latest (optional) |

Verify the installations:

```bash
python --version
node --version
npm --version
git --version
docker --version
```

---

## 4. Project Structure

```text
ECRMS/
│
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── db/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   └── main.py
│   │
│   ├── tests/
│   ├── alembic/
│   ├── requirements.txt
│   ├── alembic.ini
│   └── .env.example
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── layouts/
│   │   ├── pages/
│   │   ├── routes/
│   │   └── tests/
│   │
│   ├── package.json
│   ├── vite.config.js
│   └── .env.example
│
├── docs/
│   ├── er-diagram.md
│   ├── state-diagram.md
│   ├── permission-matrix.md
│   ├── validation-rules.md
│   └── api-notes.md
│
├── docker-compose.yml
├── .gitignore
└── README.md
```

*Note: Adjust the directory names to match the actual repository structure.*

---

## 5. Clone the Repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>

cd ECRMS
```

---

## 6. Backend Setup

### Step 1: Navigate to Backend

```bash
cd backend
```

### Step 2: Create a Virtual Environment

```bash
python -m venv venv
```

Activate the environment.

**Windows:**

```powershell
venv\Scripts\Activate.ps1
```

**Linux / macOS:**

```bash
source venv/bin/activate
```

### Step 3: Install Dependencies

```bash
pip install -r requirements.txt
```

### Step 4: Configure Environment Variables

Create a `.env` file inside the backend directory.

Example:

```env
APP_NAME=ECRMS
DEBUG=True

DATABASE_URL=mssql+pyodbc://USERNAME:PASSWORD@localhost:1433/ECRMS?driver=ODBC+Driver+18+for+SQL+Server&TrustServerCertificate=yes

SECRET_KEY=your-secret-key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
```

Replace the database username, password, and other values with your local configuration.

**Important:** Never commit `.env` files or production secrets to GitHub.

---

## 7. Database Setup

ECRMS uses Microsoft SQL Server as its relational database.

### Step 1: Create Database

Open SQL Server Management Studio (SSMS).

Execute:

```sql
CREATE DATABASE ECRMS;
```

### Step 2: Verify Database Connection

Ensure:

- SQL Server service is running.
- TCP/IP connections are enabled.
- SQL Server authentication is configured if required.
- Port 1433 is accessible.
- The ODBC Driver for SQL Server is installed.

### Step 3: Run Database Migrations

If the project uses Alembic:

```bash
alembic upgrade head
```

To check the current migration version:

```bash
alembic current
```

To create a new migration:

```bash
alembic revision --autogenerate -m "description"
```

### Step 4: Seed Initial Data

Run the project's seed script if available.

Example:

```bash
python -m app.db.seed
```

The seed process should initialize the required:

- Roles.
- Permissions.
- Default administrative data.
- Other required lookup records.

*Use the actual seed command configured in the project.*

---

## 8. Run the Backend

From the backend directory:

```bash
uvicorn app.main:app --reload
```

Backend URL:

```text
http://127.0.0.1:8000
```

Swagger API Documentation:

```text
http://127.0.0.1:8000/docs
```

Alternative API documentation:

```text
http://127.0.0.1:8000/redoc
```

---

## 9. Frontend Setup

### Step 1: Open a New Terminal

Navigate to the frontend directory:

```bash
cd frontend
```

### Step 2: Install Dependencies

```bash
npm install
```

### Step 3: Configure Environment Variables

Create a `.env` file inside the frontend directory.

Example:

```env
VITE_API_URL=http://127.0.0.1:8000
```

### Step 4: Run the Frontend

```bash
npm run dev
```

Frontend URL:

```text
http://localhost:5173
```

---

## 10. Running Tests

### Backend Testing – Pytest

Navigate to the backend directory and activate the virtual environment.

Install testing dependencies if necessary:

```bash
pip install pytest pytest-cov
```

Run all backend tests:

```bash
pytest
```

Run tests with detailed output:

```bash
pytest -v
```

Run tests with coverage:

```bash
pytest --cov=app --cov-report=html
```

### Frontend Testing – Vitest

Navigate to the frontend directory.

Run all frontend tests:

```bash
npm run test
```

Run tests in watch mode:

```bash
npm run test -- --watch
```

Run tests once:

```bash
npm run test -- --run
```

Generate coverage:

```bash
npm run test -- --coverage
```

*Ensure the corresponding scripts and coverage dependencies are configured in package.json.*

---

## 11. Demo Accounts

Use the following table to document the demo accounts created through the database seed process.

| Role | Email | Password |
|---|---|---|
| Administrator | [Admin Email] | [Demo Password] |
| Manager | [Manager Email] | [Demo Password] |
| Employee | [Employee Email] | [Demo Password] |

**Security Notice:**
- Demo accounts should only be used in development or demonstration environments.
- Never use demo passwords in production.
- Store passwords as securely hashed values in the database.
- Replace the placeholders with actual seeded demo credentials before publishing this README.

---

## 12. Documentation

Additional technical documentation is available in the `docs/` directory.

| Document | Description |
|---|---|
| [ER Diagram](docs/er-diagram.md) | Database entities, attributes, relationships, and constraints. |
| [State Diagram](docs/state-diagram.md) | Application workflow and state transitions. |
| [Permission Matrix](docs/permission-matrix.md) | Role-wise access and permission definitions. |
| [Validation Rules](docs/validation-rules.md) | Frontend and backend validation requirements. |
| [API Notes](docs/api-notes.md) | API endpoints, request formats, response formats, and error handling. |

---

## 13. Environment Variables

The project uses environment variables to configure application settings.

### Backend

| Variable | Description |
|---|---|
| APP_NAME | Application name |
| DEBUG | Debug mode |
| DATABASE_URL | SQL Server connection string |
| SECRET_KEY | Authentication secret |
| ALGORITHM | JWT signing algorithm |
| ACCESS_TOKEN_EXPIRE_MINUTES | Access token expiration |

### Frontend

| Variable | Description |
|---|---|
| VITE_API_URL | Backend API base URL |

Do not push actual credentials or sensitive environment configuration to GitHub.

---

## 14. Troubleshooting

### Database Connection Failed

Check:

- SQL Server is running.
- Database name is correct.
- Database credentials are valid.
- TCP/IP is enabled.
- Port 1433 is accessible.
- ODBC Driver is installed.

### Backend Import Errors

Ensure:

```bash
pip install -r requirements.txt
```

Activate the correct Python virtual environment.

### Frontend Dependency Errors

Try:

```bash
npm install
```

### API Connection Errors

Verify:

- Backend is running.
- Frontend API URL is correct.
- CORS is configured correctly.
- API endpoint paths are correct.

### Migration Errors

Check the database connection and migration configuration before running:

```bash
alembic upgrade head
```

---

## 15. Development Workflow

Recommended development workflow:

1. Create a feature branch.
2. Implement the required functionality.
3. Write backend tests using Pytest.
4. Write frontend tests using Vitest.
5. Run the complete test suites.
6. Commit changes with meaningful messages.
7. Push changes to GitHub.
8. Create a Pull Request when applicable.

Example:

```bash
git checkout -b feature/employee-management

git add .

git commit -m "Add employee management functionality"

git push origin feature/employee-management
```

---

## 16. License

This project is developed for educational and software development purposes.

Add the appropriate license information if the project is distributed publicly.

---

## 17. Author

**Project:** Employee & Customer Relationship Management System (ECRMS)

**Backend:** FastAPI and Python

**Frontend:** React and JavaScript

**Database:** Microsoft SQL Server
