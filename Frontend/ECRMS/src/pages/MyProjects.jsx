import { useEffect, useMemo, useState } from "react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/MyProjects.css";

const normalizeRole = (role) =>
    String(role || "").trim().toUpperCase().replace(/[\s-]+/g, "_");

const formatId = (id) => (id ? `${String(id).slice(0, 8)}…` : "—");

const displayName = (name) => {
    const value = String(name || "").trim();
    return value || "Name unavailable";
};

function getUserProjectRoles(project, userId, userRoles = []) {
    if (!userId) return [];

    const roles = userRoles.map(normalizeRole);
    const assigned = [];

    if (
        roles.includes("DEVELOPER") &&
        (project.developer_ids || []).some((id) => String(id) === String(userId))
    ) {
        assigned.push("Developer");
    }

    if (
        roles.includes("REVIEWER") &&
        String(project.reviewer_id) === String(userId)
    ) {
        assigned.push("Reviewer");
    }

    if (
        roles.includes("APPROVER") &&
        String(project.approver_id) === String(userId)
    ) {
        assigned.push("Approver");
    }

    if (
        roles.includes("RELEASE_MANAGER") &&
        String(project.release_manager_id) === String(userId)
    ) {
        assigned.push("Release Manager");
    }

    return assigned;
}

function MyProjects() {
    const { user } = useAuth();

    const [projects, setProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("ALL");
    const [selectedProject, setSelectedProject] = useState(null);

    const fetchMyProjects = async () => {
        setLoading(true);
        setError("");

        try {
            // This endpoint now returns assigned users' names along with their IDs.
            const response = await api.get("/projects/my-projects");
            setProjects(Array.isArray(response.data) ? response.data : []);
        } catch (err) {
            setError(
                err.response?.data?.detail ||
                "Unable to load your projects. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchMyProjects();
        // The endpoint uses the authenticated session to identify the user.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const myProjects = useMemo(
        () =>
            projects.map((project) => ({
                ...project,
                assignedRoles: getUserProjectRoles(
                    project,
                    user?.id,
                    user?.roles || []
                ),
            })),
        [projects, user?.id, user?.roles]
    );

    const filteredProjects = useMemo(() => {
        const term = search.trim().toLowerCase();

        return myProjects.filter((project) => {
            const developerNames = (project.developer_names || []).join(" ");

            const matchesSearch =
                !term ||
                String(project.name || "").toLowerCase().includes(term) ||
                String(project.id || "").toLowerCase().includes(term) ||
                String(project.user_name || "").toLowerCase().includes(term) ||
                String(project.reviewer_name || "").toLowerCase().includes(term) ||
                String(project.approver_name || "").toLowerCase().includes(term) ||
                String(project.release_manager_name || "").toLowerCase().includes(term) ||
                developerNames.toLowerCase().includes(term) ||
                project.assignedRoles.some((role) =>
                    role.toLowerCase().includes(term)
                );

            const matchesStatus =
                statusFilter === "ALL" ||
                (statusFilter === "ACTIVE" && project.is_active) ||
                (statusFilter === "INACTIVE" && !project.is_active);

            return matchesSearch && matchesStatus;
        });
    }, [myProjects, search, statusFilter]);

    const activeCount = myProjects.filter((project) => project.is_active).length;
    const inactiveCount = myProjects.length - activeCount;

    const isAdmin = (user?.roles || []).some(
        (role) => normalizeRole(role) === "ADMIN"
    );

    if (isAdmin) {
        return (
            <div className="my-projects-access-denied">
                <i className="bi bi-shield-lock" />
                <h3>Page not available</h3>
                <p>My Projects is available to non-Admin project roles.</p>
            </div>
        );
    }

    return (
        <div className="my-projects-page">
            <div className="my-projects-header">
                <div>
                    <span className="my-projects-eyebrow">WORKSPACE</span>
                    <h2>My Projects</h2>
                    <p>View projects assigned to you across your ECRMS roles.</p>
                </div>

                <button
                    type="button"
                    className="my-projects-refresh"
                    onClick={fetchMyProjects}
                    disabled={loading}
                >
                    <i className="bi bi-arrow-clockwise" /> Refresh
                </button>
            </div>

            <div className="my-projects-summary">
                <div className="my-projects-summary-card">
                    <div className="my-projects-summary-icon total">
                        <i className="bi bi-kanban" />
                    </div>
                    <div>
                        <span>Total Projects</span>
                        <strong>{myProjects.length}</strong>
                    </div>
                </div>

                <div className="my-projects-summary-card">
                    <div className="my-projects-summary-icon active">
                        <i className="bi bi-check-circle" />
                    </div>
                    <div>
                        <span>Active Projects</span>
                        <strong>{activeCount}</strong>
                    </div>
                </div>

                <div className="my-projects-summary-card">
                    <div className="my-projects-summary-icon inactive">
                        <i className="bi bi-pause-circle" />
                    </div>
                    <div>
                        <span>Inactive Projects</span>
                        <strong>{inactiveCount}</strong>
                    </div>
                </div>
            </div>

            <div className="my-projects-toolbar">
                <div className="my-projects-search">
                    <i className="bi bi-search" />
                    <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search by project name, ID or assigned role..."
                    />
                    {search && (
                        <button
                            type="button"
                            aria-label="Clear search"
                            onClick={() => setSearch("")}
                        >
                            <i className="bi bi-x-lg" />
                        </button>
                    )}
                </div>

                <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter projects by status"
                >
                    <option value="ALL">All Status</option>
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                </select>
            </div>

            {loading ? (
                <div className="my-projects-state">
                    <div className="spinner-border text-primary" role="status">
                        <span className="visually-hidden">Loading...</span>
                    </div>
                    <p>Loading your projects...</p>
                </div>
            ) : error ? (
                <div className="my-projects-error">
                    <i className="bi bi-exclamation-triangle" />
                    <div>
                        <strong>Unable to load projects</strong>
                        <p>{error}</p>
                        <button type="button" onClick={fetchMyProjects}>
                            Try Again
                        </button>
                    </div>
                </div>
            ) : filteredProjects.length === 0 ? (
                <div className="my-projects-empty">
                    <div className="my-projects-empty-icon">
                        <i className="bi bi-folder2-open" />
                    </div>
                    <h3>
                        {myProjects.length === 0
                            ? "No projects assigned yet"
                            : "No matching projects"}
                    </h3>
                    <p>
                        {myProjects.length === 0
                            ? "Projects assigned to you will appear here."
                            : "Try changing your search or status filter."}
                    </p>

                    {(search || statusFilter !== "ALL") && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch("");
                                setStatusFilter("ALL");
                            }}
                        >
                            Clear Filters
                        </button>
                    )}
                </div>
            ) : (
                <>
                    <div className="my-projects-results-heading">
                        <h3>Assigned Projects</h3>
                        <span>
                            Showing {filteredProjects.length} of {myProjects.length}
                        </span>
                    </div>

                    <div className="my-projects-grid">
                        {filteredProjects.map((project) => (
                            <article className="my-project-card" key={project.id}>
                                <div className="my-project-card-top">
                                    <div className="my-project-card-icon">
                                        <i className="bi bi-folder2" />
                                    </div>

                                    <span
                                        className={`my-project-status ${
                                            project.is_active ? "is-active" : "is-inactive"
                                        }`}
                                    >
                                        <span />
                                        {project.is_active ? "Active" : "Inactive"}
                                    </span>
                                </div>

                                <h3>{project.name}</h3>
                                <p className="my-project-id" title={project.id}>
                                    Project ID: {formatId(project.id)}
                                </p>

                                <div className="my-project-role-section">
                                    <span className="my-project-field-label">
                                        Your assigned role
                                    </span>
                                    <div className="my-project-role-list">
                                        {project.assignedRoles.length ? (
                                            project.assignedRoles.map((role) => (
                                                <span className="my-project-role" key={role}>
                                                    {role}
                                                </span>
                                            ))
                                        ) : (
                                            <span className="my-project-role">
                                                Project member
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="my-project-card-footer">
                                    <span>
                                        <i className="bi bi-people" />{" "}
                                        {(project.developer_ids || []).length} Developers
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedProject(project)}
                                    >
                                        View Details <i className="bi bi-arrow-right" />
                                    </button>
                                </div>
                            </article>
                        ))}
                    </div>
                </>
            )}

            {selectedProject && (
                <div
                    className="my-project-modal-backdrop"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) {
                            setSelectedProject(null);
                        }
                    }}
                >
                    <div
                        className="my-project-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="my-project-modal-title"
                    >
                        <div className="my-project-modal-header">
                            <div>
                                <span className="my-projects-eyebrow">
                                    PROJECT DETAILS
                                </span>
                                <h3 id="my-project-modal-title">
                                    {selectedProject.name}
                                </h3>
                            </div>

                            <button
                                type="button"
                                aria-label="Close"
                                onClick={() => setSelectedProject(null)}
                            >
                                <i className="bi bi-x-lg" />
                            </button>
                        </div>

                        <div className="my-project-modal-body">
                            <div className="my-project-detail-row">
                                <span>Project ID</span>
                                <strong>{selectedProject.id}</strong>
                            </div>

                            <div className="my-project-detail-row">
                                <span>Status</span>
                                <strong
                                    className={
                                        selectedProject.is_active
                                            ? "project-detail-active"
                                            : "project-detail-inactive"
                                    }
                                >
                                    {selectedProject.is_active ? "Active" : "Inactive"}
                                </strong>
                            </div>

                            <div className="my-project-detail-row">
                                <span>Your name</span>
                                <strong>
                                    {displayName(selectedProject.user_name || user?.name)}
                                </strong>
                            </div>

                            <div className="my-project-detail-row">
                                <span>Your role(s)</span>
                                <strong>
                                    {selectedProject.assignedRoles.join(", ") ||
                                        "Project member"}
                                </strong>
                            </div>

                            <div className="my-project-detail-row">
                                <span>Reviewer</span>
                                <strong>{displayName(selectedProject.reviewer_name)}</strong>
                            </div>

                            <div className="my-project-detail-row">
                                <span>Approver</span>
                                <strong>{displayName(selectedProject.approver_name)}</strong>
                            </div>

                            <div className="my-project-detail-row">
                                <span>Release Manager</span>
                                <strong>
                                    {displayName(selectedProject.release_manager_name)}
                                </strong>
                            </div>

                            <div className="my-project-detail-row">
                                <span>Developer count</span>
                                <strong>
                                    {(selectedProject.developer_ids || []).length}
                                </strong>
                            </div>

                            <div className="my-project-developer-list">
                                <span>Developers</span>
                                {(selectedProject.developer_names || []).length ? (
                                    selectedProject.developer_names.map((name, index) => (
                                        <code
                                            key={
                                                selectedProject.developer_ids?.[index] ||
                                                `${name}-${index}`
                                            }
                                        >
                                            {displayName(name)}
                                        </code>
                                    ))
                                ) : (
                                    <small>No developers assigned.</small>
                                )}
                            </div>
                        </div>

                        <div className="my-project-modal-footer">
                            <button
                                type="button"
                                onClick={() => setSelectedProject(null)}
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default MyProjects;
