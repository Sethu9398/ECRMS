ECRMS Trainee Programme
Enterprise Change & Release Management System — Full-Stack Training Assignment (React + Bootstrap, FastAPI, PostgreSQL)
Programme overview
The assignment is split into two phases. Phase 1 is a complete, working system on its own. Phase 2 extends the same codebase with advanced enterprise features. Every gap from the original single-phase brief is resolved with an exact rule.
Phase	Duration	Effort	Focus	Entry condition
Phase 1: Core	20 working days	160 hours	Rule-enforced workflow, permissions, validation, versions, concurrency, attachments, scheduling, audit log, tests	Programme start
Phase 2: Advanced	15 working days	120 hours	Security review, separation of duties, multi-role users, token hardening, deployment rollback, audit protection, API v2, duplicates, notifications, E2E tests, DevOps	Phase 1 score of 70 or more
Total	35 working days	280 hours		

How to use this document
•	Trainee: Phase 1 and Phase 2 are issued as separate documents. Finish Phase 1 completely before starting Phase 2. Do not build Phase 2 features during Phase 1; they are listed as out of scope on purpose.
•	Trainer: review the design at each phase's Day 1–2 checkpoint, review every Pull Request, and test the backend rules directly through the API (not only the UI) at the end of each phase.
•	If something is unclear, ask the trainer and record the answer in docs/decisions.md. Do not guess silently.
•	Working days exclude weekly off-days and declared holidays.

 Phase 1 — Core Change Request & Release Tracker (20 Working Days)
Item	Value
Level	Intermediate
Duration	20 working days × 8 hours = 160 hours
Deadline	End of working day 20 (weekly off-days and declared holidays excluded)
Frontend	React (Vite) + Bootstrap 5
Backend	Python + FastAPI
Database	PostgreSQL

1. What you are building
A web application that controls how a software change moves from idea → review → approval → scheduled release → deployed.
Example: A developer wants to release a payment-gateway fix to Production. They cannot just deploy it. They must:
1.	Write a change request and attach testing evidence.
2.	Get it checked by a Reviewer.
3.	Get it approved by one or more Approvers.
4.	Have a Release Manager book a deployment slot and record the result.
Every step is checked by the backend. Hiding buttons in React is not enough: if someone calls the API directly with Postman, the rules must still hold.
This is not a plain CRUD app. What matters is the workflow, permissions, validation, history and tests, not the number of screens.
2. Technology
Layer	Use
Frontend	React 18+ with Vite, React Router, Bootstrap 5
Frontend state	React Context (for logged-in user and token)
HTTP client	fetch or Axios
Backend	FastAPI, Pydantic v2
Database access	SQLAlchemy 2.x (sync style is fine)
Migrations	Alembic
Auth	JWT access token, password hashing with bcrypt (via passlib or pwdlib)
Backend tests	Pytest + FastAPI TestClient (or HTTPX) against a separate test database
Frontend tests	Vitest + React Testing Library
Local setup	Docker Compose for PostgreSQL (backend in Compose is a bonus)
Source control	Git + GitHub, feature branches and Pull Requests
CI	GitHub Actions: run backend tests and frontend build/tests

Pin all dependency versions (requirements.txt / package-lock.json). State the Python and Node versions in the README.
3. Roles
Each user has exactly one role, stored on the users table. There are no multi-role users.
Role	What they do
Developer	Creates change requests, edits own drafts, uploads evidence, submits, fixes returned requests, cancels own drafts
Reviewer	Reviews requests assigned to them: either clears them or returns them for changes
Approver	Approves or rejects requests waiting for approval
Release Manager	Schedules approved requests and records the deployment result
Admin	Manages projects and users (activate/deactivate), views the audit log

3.1 Permission matrix (enforced by the backend)
Action	Developer	Reviewer	Approver	Release Mgr	Admin
Create request	Yes	No	No	No	No
Edit / cancel request	Own, only in Draft or Needs Changes	No	No	No	No
Upload / delete attachment	Own, only in Draft or Needs Changes	No	No	No	No
Submit request	Own	No	No	No	No
View request	Own only	Assigned to them only	All except Draft	All except Draft	All
Download attachment	Same as "View request"	Same	Same	Same	Same
Review (clear / return)	No	Assigned to them	No	No	No
Approve / reject	No	No	Yes (not own)	No	No
Schedule / record deployment	No	No	No	Yes	No
View version history	Own	Assigned	Yes	Yes	Yes
Manage users & projects	No	No	No	No	Yes
View audit log	No	No	No	No	Yes

Rules:
•	Define permissions in one place in the code (for example app/core/permissions.py) and use a FastAPI dependency to check them.
•	The user ID and role always come from the JWT / database, never from the request body.
•	Inactive users get 401 on every request, even if their token is still valid. Check is_active on each request.
•	If a user asks for a request they are not allowed to see, return 404 (do not reveal that it exists).
•	If a user can see a request but the action is not allowed for them, return 403.
4. Workflow (state machine)
4.1 States
State	Meaning
DRAFT	Developer is writing it. Editable.
IN_REVIEW	Submitted; waiting for the assigned reviewer. Locked.
NEEDS_CHANGES	Reviewer returned it. Editable by the owner again.
PENDING_APPROVAL	Reviewer cleared it; waiting for approver(s).
APPROVED	All required approvals received.
REJECTED	An approver rejected it. Final.
SCHEDULED	Release Manager booked a deployment window.
COMPLETED	Deployment succeeded. Final.
FAILED	Deployment failed. Final.
CANCELLED	Owner cancelled it before review finished. Final.

4.2 Transition table (implement exactly this)
From	Action (endpoint)	To	Who	Extra rules
—	create	DRAFT	Developer	
DRAFT	submit	IN_REVIEW	Owner	All submit rules in §5.2 pass
NEEDS_CHANGES	submit	IN_REVIEW	Owner	All submit rules pass
DRAFT, NEEDS_CHANGES	cancel	CANCELLED	Owner	
IN_REVIEW	review decision=CLEAR	PENDING_APPROVAL	Assigned reviewer	Comment required
IN_REVIEW	review decision=RETURN	NEEDS_CHANGES	Assigned reviewer	Comment required
PENDING_APPROVAL	approve	PENDING_APPROVAL or APPROVED	Approver (not the owner)	Becomes APPROVED when the required count is reached (§6)
PENDING_APPROVAL	reject	REJECTED	Approver (not the owner)	Comment required
APPROVED	schedule	SCHEDULED	Release Manager	Window rules (§7)
SCHEDULED	schedule (again)	SCHEDULED	Release Manager	Reschedule; same window rules
SCHEDULED	deploy result=COMPLETED	COMPLETED	Release Manager	Deployment notes required
SCHEDULED	deploy result=FAILED	FAILED	Release Manager	Failure reason + incident ref + rolled-back flag

Any other combination returns 409 Conflict with code INVALID_TRANSITION.
Requirements:
•	Keep this table as data in code (for example a dict) and check every action against it.
•	There must be no endpoint that lets the client set status directly. Sending status in a PATCH body must fail with 422.
•	Each transition updates the request, writes the audit log entry and any related rows (review, approval, deployment) in one database transaction. If anything fails, nothing is saved.
•	Draw this as a state diagram in your design document.
5. Change request fields and validation
5.1 Fields
Field	Type	Rule (checked when filled in)
title	text	Trimmed, 10–150 characters
description	text	Trimmed, 30–2000 characters
project_id	FK	Existing active project
change_type	enum	FEATURE, BUG_FIX, SECURITY_PATCH, INFRASTRUCTURE
environment	enum	DEV, STAGING, PRODUCTION
risk_level	enum	LOW, MEDIUM, HIGH, CRITICAL
justification	text	Trimmed, 20–1000 characters
implementation_details	text	Trimmed, 30–2000 characters
rollback_plan	text	Trimmed, 20–1000 characters
requested_date	date	At least 1 day after today
reviewer_id	FK	User with role Reviewer, active, not the owner

5.2 Draft vs submit rules
•	Saving a draft: only title and project_id are required. Any other field that is filled in must still pass its rule.
•	Submitting: all fields are required, must pass their rules, and the request must have at least 1 attachment.
•	If submit fails, return 422 with a list of every field that failed. The request stays in its current state and no audit entry or version is created.
5.3 API input rules
•	Whitespace-only text counts as empty.
•	Unknown fields in the JSON body are rejected (model_config = ConfigDict(extra="forbid")) → 422.
•	Wrong types or malformed JSON → 422.
•	Enums and lengths are also enforced in the database (CHECK constraints or PostgreSQL enums, VARCHAR(n)).
5.4 Standard error format (use for every error)
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request could not be submitted.",
    "details": [
      { "field": "rollback_plan", "message": "Must be at least 20 characters." }
    ]
  }
}
Error codes to use: VALIDATION_ERROR (422), UNAUTHORIZED (401), FORBIDDEN (403), NOT_FOUND (404), INVALID_TRANSITION (409), STALE_VERSION (409), SCHEDULE_CONFLICT (409), DUPLICATE_APPROVAL (409). Never return stack traces.
6. Business rules
#	Rule	Expected behaviour
R1	No self-approval	The owner cannot approve or reject their own request → 403
R2	Approval count	LOW / MEDIUM / HIGH need 1 approval; CRITICAL needs 2 different approvers
R3	Production security patch	SECURITY_PATCH going to PRODUCTION also needs 2 approvals, whatever its risk level
R4	No duplicate approval	The same approver cannot approve the same request twice → 409 DUPLICATE_APPROVAL; also enforced with a unique constraint (change_request_id, approver_id)
R5	Only the assigned reviewer reviews	Any other reviewer → 404 (not visible to them)
R6	Reviewer must be valid	On save and submit, reviewer_id must be an active Reviewer and not the owner
R7	Rejected is final	A rejected request cannot be scheduled or deployed → 409
R8	Comments required	Review, reject and approve need a comment of 10–1000 characters
R9	Inactive project	A request for an inactive project cannot be created or submitted

7. Scheduling and deployment
Schedule (POST /changes/{id}/schedule) body: start_at, end_at (UTC datetimes).
•	start_at must be in the future.
•	end_at must be after start_at, and the window can be at most 4 hours long.
•	Conflict rule: two windows overlap when new.start_at < existing.end_at AND new.end_at > existing.start_at. A window may not overlap another SCHEDULED request with the same project and environment → 409 SCHEDULE_CONFLICT. The response should name the conflicting request's ID.
•	Rescheduling replaces the old window. Ignore the request's own current window when checking for conflicts.
Deploy (POST /changes/{id}/deploy) body:
Result	Required fields
COMPLETED	notes (10–1000 characters)
FAILED	failure_reason (20–1000 characters), incident_ref (format INC- followed by digits, e.g. INC-1042), rolled_back (true/false)

Store schedule and outcome in a deployments table (one row per request).
8. Record history
8.1 Versions (content history)
•	Table change_request_versions: id, change_request_id, version_number, snapshot (JSONB of all editable fields), changed_by, created_at.
•	Version 1 is saved when the request is created. Each successful PATCH adds version n+1. Status changes do not create versions; they go to the audit log.
•	change_requests.version always equals the latest version_number.
•	Saving the new version and updating the request happen in one transaction.
•	There are no API endpoints to edit or delete versions.
•	UI: a version list. Selecting a version shows its fields, with the fields that changed since the previous version highlighted. Work out the difference in the frontend or backend; your choice.
8.2 Optimistic concurrency (no silent overwrites)
•	GET returns version.
•	PATCH must include the version the client edited.
•	If it does not match the current version → 409 STALE_VERSION, message: "This request was changed by someone else. Reload and try again." Nothing is saved.
•	The UI shows this message and offers a reload.
8.3 Audit log
Table audit_logs: id, actor_id, action, entity_type, entity_id, details (JSONB), created_at.
Log at least these actions: LOGIN_SUCCESS, LOGIN_FAILED, CR_CREATED, CR_UPDATED, CR_SUBMITTED, CR_CANCELLED, CR_REVIEWED, CR_APPROVED, CR_REJECTED, CR_SCHEDULED, CR_DEPLOYED, ATTACHMENT_UPLOADED, ATTACHMENT_DELETED, PERMISSION_DENIED (any 403), USER_STATUS_CHANGED.
•	For status changes, put from_status and to_status in details.
•	Never log passwords or tokens.
•	The API only reads the audit log (Admin only). There are no update or delete endpoints.
9. Attachments (testing evidence)
•	Allowed types: PDF, PNG, JPG/JPEG, TXT. Maximum 5 MB per file and 5 files per request.
•	Check all three:
a.	The extension is in the allowed list.
b.	The file's first bytes match the type:
▪	PDF starts with %PDF
▪	PNG starts with \x89PNG
▪	JPG starts with \xFF\xD8\xFF
▪	TXT must decode as UTF-8
c.	The size is within the limit.
Failures → 422.
•	Save files to a private folder outside any static/public directory, under a generated UUID name. Store the original name, size, content type and uploader in an attachments table.
•	Downloads go through GET /api/v1/attachments/{id}/download, which applies the same visibility rule as viewing the request.
10. Authentication
•	POST /api/v1/auth/login with email + password → access_token (JWT, expires in 60 minutes) and user info.
•	The JWT holds the user ID. The role and is_active are read from the database on each request.
•	The frontend keeps the token in memory, or in sessionStorage (acceptable for this assignment). On any 401 it goes back to the login page with a "Session expired" message.
•	Logout clears the token on the client side. Server-side revocation is not required.
•	Wrong email and wrong password give the same error message.
•	No self-registration. Users come from the seed script or the Admin screen.
•	CORS: allow only the frontend dev URL (from an environment variable).
•	Secrets (DB URL, JWT secret) come from .env. Commit only .env.example.
Bonus (not required): refresh tokens, login rate limiting.
11. API endpoints
Every route starts with /api/v1. FastAPI's /docs must show them all.
Method	Path	Purpose	Who
POST	/auth/login	Log in	Anyone
GET	/me	Current user	Logged in
GET	/projects	List active projects	Logged in
POST	/projects	Create project	Admin
PATCH	/projects/{id}	Rename / activate / deactivate	Admin
GET	/users?role=REVIEWER	List active users by role (for the reviewer dropdown)	Logged in
GET	/admin/users	List all users	Admin
POST	/admin/users	Create user	Admin
PATCH	/admin/users/{id}	Activate / deactivate	Admin
POST	/changes	Create draft	Developer
GET	/changes	List visible requests (pagination, filter by status/project, sort by date)	Logged in
GET	/changes/{id}	Request detail incl. reviews, approvals, deployment, attachments	Visible
PATCH	/changes/{id}	Update draft (with version)	Owner
POST	/changes/{id}/submit	Submit	Owner
POST	/changes/{id}/cancel	Cancel	Owner
POST	/changes/{id}/review	{decision: CLEAR | RETURN, comment}	Assigned reviewer
POST	/changes/{id}/approve	{comment}	Approver
POST	/changes/{id}/reject	{comment}	Approver
POST	/changes/{id}/schedule	{start_at, end_at}	Release Manager
POST	/changes/{id}/deploy	Deployment result (§7)	Release Manager
GET	/changes/{id}/versions	Version list with snapshots	See matrix
POST	/changes/{id}/attachments	Upload (multipart)	Owner
DELETE	/attachments/{id}	Delete attachment	Owner, Draft / Needs Changes only
GET	/attachments/{id}/download	Download	Visible
GET	/audit-logs	Paginated, filter by action / entity / date	Admin
GET	/dashboard	Counts for the current user's role	Logged in

Code organisation (suggested):
backend/app/
  main.py
  core/        # config, security, permissions, errors
  db/          # session, base
  models/      # SQLAlchemy models
  schemas/     # Pydantic models
  services/    # business rules + transitions (no FastAPI imports here)
  api/v1/      # routers: thin; call services
  tests/
backend/alembic/
frontend/src/
  api/  context/  components/  pages/  tests/
Route handlers must stay thin: all workflow and permission rules live in services/.
12. Database
Expected tables (you design the columns, keys and constraints):
users, projects, change_requests, change_request_versions, reviews, approvals, attachments, deployments, audit_logs
Requirements:
•	Primary keys, foreign keys, NOT NULL, CHECK constraints and the unique constraint for approvals.
•	Indexes on change_requests(status), change_requests(owner_id), change_requests(reviewer_id), deployments(project_id, environment, start_at), audit_logs(created_at).
•	No hard deletes for users, projects or change requests. Use is_active or the CANCELLED status. Attachments may be deleted only in Draft / Needs Changes.
•	Store all timestamps as UTC (timestamptz); the UI shows local time.
•	Every schema change goes through Alembic. alembic upgrade head on an empty database must build everything.
•	Provide a seed script that creates 1 active project, 1 inactive project and these users:
–	2 Developers
–	2 Reviewers
–	3 Approvers
–	1 Release Manager
–	1 Admin
–	1 inactive user
The demo and tests depend on these users.
•	Draw an ER diagram before coding (dbdiagram.io, draw.io, or Mermaid in the repo).
13. Frontend screens
#	Screen	Must have
1	Login	Form validation, error message, redirect by role
2	Dashboard	Role-specific counts (e.g. Developer: my drafts / returned; Reviewer: assigned to me; Approver: waiting; Release Mgr: approved / scheduled)
3	Change request list	Table with pagination, status filter, sort by date, status badges
4	Change request form	Create / edit draft, all fields with inline errors, Save Draft and Submit buttons, attachment upload list
5	Request detail	All fields, status, attachments (download), reviews, approvals, deployment info, and only the action buttons the user may use
6	Review queue	Requests assigned to me in IN_REVIEW, with a Clear / Return modal and a required comment
7	Approval queue	Requests in PENDING_APPROVAL, approvals so far (e.g. "1 of 2"), Approve / Reject with comment
8	Release board	Approved and scheduled requests, schedule modal (shows conflict error), deployment result modal
9	Version history	Version list plus changed-field highlighting (on the detail page or a tab)
10	Admin	Users (create / activate / deactivate), projects (create / activate / deactivate), audit log table with filters

General:
•	Bootstrap layout that works on mobile and desktop.
•	Loading spinner, empty state ("No requests yet"), success toast and error alert on every data screen.
•	A confirmation dialog before Submit, Cancel, Reject and recording a deployment result.
•	Show backend validation messages next to the related field.
•	Protected routes redirect to login. Role checks in the UI are for convenience only; the backend is the real guard.
14. Testing
Write tests as you build each module, not at the end.
14.1 Backend: at least 40 tests, including all of these
Auth
1.	Valid login works.
2.	Wrong password → 401 with a generic message.
3.	Inactive user cannot log in.
4.	An inactive user's existing token → 401.
5.	No token → 401.
Permissions / IDOR
1.	Developer A cannot view Developer B's request → 404.
2.	A reviewer who is not assigned cannot review → 404.
3.	Developer calling /approve → 403, and no approval row is created.
4.	Owner cannot approve their own request (create an approver-owned case through fixtures or a direct DB insert) → 403.
5.	Non-admin calling /audit-logs → 403.
Validation
1.	A draft with only title and project saves.
2.	Title 9 chars → 422; 10 chars → OK; 150 → OK; 151 → 422.
3.	Whitespace-only description on submit → 422.
4.	Submit without rollback plan → 422, status still DRAFT, no CR_SUBMITTED audit row.
5.	Submit without an attachment → 422.
6.	Inactive project → 422.
7.	Invalid enum value → 422.
8.	Unknown field / status in PATCH body → 422.
9.	requested_date in the past → 422.
10.	reviewer_id not a reviewer → 422.
Workflow
1.	Full happy path: draft → completed.
2.	Return → edit → resubmit works.
3.	Editing an IN_REVIEW request → 409.
4.	Scheduling a REJECTED request → 409.
5.	Approving a DRAFT request → 409.
Approvals
1.	CRITICAL stays PENDING_APPROVAL after 1 approval and becomes APPROVED after 2.
2.	Same approver approving twice → 409.
3.	SECURITY_PATCH + PRODUCTION needs 2 approvals.
Versions / concurrency
1.	Create gives version 1; each PATCH adds one version.
2.	PATCH with an old version → 409 STALE_VERSION; data unchanged.
Attachments
1.	A valid PDF uploads.
2.	A .exe is rejected.
3.	A .pdf whose content is not a PDF is rejected.
4.	A file over 5 MB is rejected.
5.	Another developer cannot download it → 404.
Scheduling / deployment
1.	Overlapping window, same project + environment → 409.
2.	Same time but different environment → OK.
3.	FAILED without incident_ref → 422.
Audit
1.	A login audit entry does not contain the password or token.
Use a separate test database and reset it between tests (transaction rollback or recreate tables). Tests must not depend on each other.
14.2 Frontend: at least 10 tests
Examples:
•	Login form shows errors.
•	Change form shows field errors from the API.
•	Submit button shows a confirmation.
•	Action buttons are shown or hidden by role and status.
•	The stale-version message is displayed.
•	Loading and empty states render.
•	Protected route redirects to login.
14.3 CI
GitHub Actions on every PR runs:
•	backend tests (with a PostgreSQL service container)
•	frontend tests
•	npm run build
15. Git workflow
•	main is protected: work only on feature/<name> branches, merged by Pull Request.
•	The trainer (or a teammate) reviews each PR. Each PR description has a summary, what was tested, and known gaps.
•	Use meaningful commit messages, e.g. feat(workflow): add review transition, test(approval): cover duplicate approval.
•	.gitignore covers .env, node_modules, __pycache__, the uploads folder and build output.
•	Never commit secrets.
•	At the end, tag v1.0.0.
16. Acceptance scenarios (you will demo these)
1.	Happy path: Developer creates a request, uploads evidence and submits → Reviewer clears → Approver approves → Release Manager schedules → records Completed. The audit log shows every step.
2.	Invalid submit: Rollback plan is empty → submit fails with a clear field error; the request stays Draft.
3.	Return and fix: Reviewer returns with a comment → Developer edits (new version created) → resubmits → Reviewer clears.
4.	Unauthorized approval: Developer calls /approve in Postman → 403. No approval row exists; a PERMISSION_DENIED audit row does.
5.	Stale edit: Two browser tabs edit the same draft. The second save gets the "changed by someone else" message, and the first save's data is kept.
6.	Critical change: A CRITICAL request needs two different approvers. The same approver cannot approve twice, and the request cannot be scheduled until both approve.
7.	Schedule conflict: A second request for the same project and environment, with an overlapping window, is blocked.
8.	Failed deployment: Recording Failed without an incident reference is rejected; with one, it is saved.
17. 20-day plan
Days	Phase	Hours	Output
1–2	Design	16	Requirements notes, ER diagram, state diagram, endpoint list, rough screen sketches
3	Project setup	8	Repo, Docker PostgreSQL, FastAPI + Alembic skeleton, React + Bootstrap skeleton, CI running
4–5	Auth & permissions	16	Users table, seed script, login, /me, permission dependency, login page, protected routes, auth tests
6–8	Change requests	24	Create / edit draft, validation, versions, concurrency, list / detail / form screens, tests
9	Attachments	8	Upload / download / delete with checks, UI, tests
10–12	Review & approval workflow	24	Transition table, submit / cancel / review / approve / reject, approval rules, queues UI, tests
13–14	Release management	16	Schedule with conflict check, deploy result, release board UI, tests
15	Audit & admin	8	Audit log writing and viewing, version history UI, admin users / projects
16–17	Testing & hardening	16	Reach test targets, fix bugs, error format everywhere, frontend tests
18	Dashboard & UI polish	8	Dashboards, loading / empty / error states, mobile check
19	Documentation	8	README, API notes, diagrams, acceptance evidence (screenshots / Postman collection)
20	Buffer & final demo	8	Final fixes, tag v1.0.0, demo
Total		160	

Checkpoints (live demo required; committed code alone does not count)
Day	Show
2	Design approved by trainer
5	Login works; each role sees its own menu; the API blocks the wrong role
9	Create / edit / version / attach a change request; stale-edit conflict works
12	Full review and approval flow, including critical (2 approvers) and return-for-changes
15	Scheduling, deployment, audit log, admin
18	All tests pass in CI; UI complete
20	Final demo of all 8 acceptance scenarios

18. Deliverables
1.	GitHub repository: frontend, backend, Alembic migrations, seed script, tests, CI workflow.
2.	README.md: prerequisites, .env setup, how to start the DB, run migrations, seed, run backend / frontend, run tests. Include demo login accounts.
3.	docs/ folder:
–	ER diagram
–	state diagram
–	permission matrix
–	list of validation rules
–	API notes (or link to /docs)
4.	Postman collection, or screenshots, showing the 8 acceptance scenarios.
5.	Final demo.
19. Marking (100)
Area	Marks
Workflow & business rules (§4, §6, §7)	20
Permissions & security (§3, §9, §10)	15
Validation & error handling (§5)	10
Versions, concurrency & audit (§8)	10
Database design & migrations (§12)	10
Backend code structure (thin routes, services, schemas)	10
Automated tests & CI (§14)	12
React structure & screens (§13)	8
Bootstrap UI / responsiveness / UX states	3
Git workflow & documentation	2
Total	100

Score	Meaning
85–100	Excellent: production-minded
70–84	Good: minor gaps
55–69	Acceptable: needs improvement
Below 55	Does not meet requirements

A good-looking UI with weak backend rules will score low. The backend is where the marks are.
20. Out of scope for Phase 1 (covered in Phase 2)
•	Separate security-review stage
•	API v2 / multiple API versions
•	Refresh tokens and token revocation lists (bonus only)
•	Email or in-app notifications
•	Duplicate-request detection
•	Users with more than one role
•	File virus scanning, cloud storage, production deployment / HTTPS setup
•	End-to-end browser tests (Playwright / Cypress): bonus only
21. Bonus ideas (only if Phase 1 is finished early)
•	Refresh tokens with rotation
•	Login rate limiting
•	Audit log CSV export
•	Playwright test for the happy path
•	Running the backend in Docker Compose too
