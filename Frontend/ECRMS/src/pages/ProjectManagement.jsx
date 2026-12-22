
import { useEffect, useMemo, useState } from "react";
import api from "../services/api";
import "../styles/ProjectManagement.css";

const initialForm = {
    name: "",
    reviewer_id: "",
    approver_id: "",
    release_manager_id: "",
    developer_ids: [],
};

function ProjectManagement() {
    const [projects, setProjects] = useState([]);
    const [users, setUsers] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");

    const [showCreateModal, setShowCreateModal] = useState(false);
    const [formData, setFormData] = useState(initialForm);
    const [creatingProject, setCreatingProject] = useState(false);
    const [createError, setCreateError] = useState("");
    const [createSuccess, setCreateSuccess] = useState("");

    const [selectedProject, setSelectedProject] = useState(null);
    const [showDetailsModal, setShowDetailsModal] = useState(false);

    const [deletingProjectId, setDeletingProjectId] = useState(null);
    const [updatingStatusId, setUpdatingStatusId] = useState(null);
    const [showEditModal, setShowEditModal] = useState(false);
    const [editingProject, setEditingProject] = useState(null);
    const [editFormData, setEditFormData] = useState(initialForm);
    const [loadingEditProject, setLoadingEditProject] = useState(false);
    const [savingProject, setSavingProject] = useState(false);
    const [editError, setEditError] = useState("");

    // Fetch projects and users
    const fetchData = async () => {
        try {
            setLoading(true);
            setError("");

            const [projectResponse, userResponse] = await Promise.all([
                api.get("/projects/all"),
                api.get("/auth/admin/users"),
            ]);

            setProjects(
                Array.isArray(projectResponse.data)
                    ? projectResponse.data
                    : []
            );

            setUsers(
                Array.isArray(userResponse.data)
                    ? userResponse.data
                    : []
            );
        } catch (err) {
            console.error("Failed to load project data:", err);
            setError(
                err.response?.data?.detail ||
                "Unable to load projects. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    // Get active users by role
    const getUsersByRole = (roleCode) => {
        return users.filter((user) =>
            (user.roles || []).some(
                (role) =>
                    role.trim().toUpperCase().replace(/[\s-]+/g, "_") === roleCode
            ) && user.is_active
        );
    };

    const developers = useMemo(
        () => getUsersByRole("DEVELOPER"),
        [users]
    );

    const reviewers = useMemo(
        () => getUsersByRole("REVIEWER"),
        [users]
    );

    const approvers = useMemo(
        () => getUsersByRole("APPROVER"),
        [users]
    );

    const releaseManagers = useMemo(
        () => getUsersByRole("RELEASE_MANAGER"),
        [users]
    );

    // Find user name using ID
    const getUserName = (userId) => {
        const user = users.find(
            (item) => String(item.id) === String(userId)
        );

        return user ? user.name : "Unknown User";
    };

    const getUserEmail = (userId) => {
        const user = users.find(
            (item) => String(item.id) === String(userId)
        );

        return user ? user.email : "";
    };

    // Search projects
    const filteredProjects = projects.filter((project) =>
        project.name?.toLowerCase().includes(search.toLowerCase())
    );

    // Form input change
    const handleFormChange = (event) => {
        const { name, value } = event.target;

        setFormData((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    // Add or remove a developer from selection
    const handleDeveloperChange = (developerId) => {
        setFormData((previous) => {
            const alreadySelected = previous.developer_ids.includes(developerId);

            return {
                ...previous,
                developer_ids: alreadySelected
                    ? previous.developer_ids.filter((id) => id !== developerId)
                    : [...previous.developer_ids, developerId],
            };
        });
    };

    // Open create modal
    const openCreateModal = () => {
        setFormData(initialForm);
        setCreateError("");
        setCreateSuccess("");
        setShowCreateModal(true);
    };

    // Close create modal
    const closeCreateModal = () => {
        if (creatingProject) return;

        setShowCreateModal(false);
        setFormData(initialForm);
        setCreateError("");
        setCreateSuccess("");
    };

    // Create project
    const handleCreateProject = async (event) => {
        event.preventDefault();

        setCreateError("");
        setCreateSuccess("");

        if (!formData.name.trim()) {
            setCreateError("Please enter the project name.");
            return;
        }

        if (!formData.reviewer_id) {
            setCreateError("Please select a Reviewer.");
            return;
        }

        if (!formData.approver_id) {
            setCreateError("Please select an Approver.");
            return;
        }

        if (!formData.release_manager_id) {
            setCreateError("Please select a Release Manager.");
            return;
        }

        if (formData.developer_ids.length === 0) {
            setCreateError("Please select at least one Developer.");
            return;
        }

        try {
            setCreatingProject(true);

            const payload = {
                name: formData.name.trim(),
                reviewer_id: formData.reviewer_id,
                approver_id: formData.approver_id,
                release_manager_id: formData.release_manager_id,
                developer_ids: formData.developer_ids,
            };

            await api.post("/projects/", payload);

            setCreateSuccess("Project created successfully!");

            await fetchData();

            setFormData(initialForm);

            setTimeout(() => {
                setShowCreateModal(false);
                setCreateSuccess("");
            }, 1000);
        } catch (err) {
            console.error("Project creation failed:", err);
            setCreateError(
                err.response?.data?.detail ||
                "Unable to create project. Please try again."
            );
        } finally {
            setCreatingProject(false);
        }
    };

    // Convert the single-project API response into the shape used by the UI.
    // GET /projects/{project_id} returns nested role objects and developer objects.
    const normalizeProjectDetails = (details) => ({
        ...details,
        reviewer_id: details.reviewer?.id || details.reviewer_id || "",
        approver_id: details.approver?.id || details.approver_id || "",
        release_manager_id:
            details.release_manager?.id || details.release_manager_id || "",
        developers: Array.isArray(details.developers)
            ? details.developers
            : (details.developer_ids || []).map((id) => ({ id: String(id) })),
    });

    // View project details using the dedicated single-project API.
    const handleViewDetails = async (project) => {
        try {
            const response = await api.get(
                `/projects/${encodeURIComponent(project.id)}`
            );
            setSelectedProject(normalizeProjectDetails(response.data));
            setShowDetailsModal(true);
        } catch (err) {
            console.error("Failed to load project details:", err);
            alert(
                err.response?.data?.detail ||
                "Unable to load project details."
            );
        }
    };

    // Open project update modal and load the latest details from the API.
    const openEditModal = async (project) => {
        setEditingProject(project);
        setEditError("");
        setEditFormData(initialForm);
        setLoadingEditProject(true);
        setShowEditModal(true);

        try {
            const response = await api.get(
                `/projects/${encodeURIComponent(project.id)}`
            );
            const details = normalizeProjectDetails(response.data);

            setEditFormData({
                name: details.name || "",
                reviewer_id: String(details.reviewer_id || ""),
                approver_id: String(details.approver_id || ""),
                release_manager_id: String(details.release_manager_id || ""),
                developer_ids: details.developers
                    .map((developer) => String(developer.id))
                    .filter(Boolean),
            });
        } catch (err) {
            console.error("Failed to load project for update:", err);
            setEditError(
                err.response?.data?.detail ||
                "Unable to load project details. Please close and try again."
            );
        } finally {
            setLoadingEditProject(false);
        }
    };

    const closeEditModal = () => {
        if (savingProject) return;
        setShowEditModal(false);
        setEditingProject(null);
        setEditFormData(initialForm);
        setEditError("");
    };

    const handleEditFormChange = (event) => {
        const { name, value } = event.target;
        setEditFormData((previous) => ({ ...previous, [name]: value }));
    };

    const handleEditDeveloperChange = (developerId) => {
        setEditFormData((previous) => ({
            ...previous,
            developer_ids: previous.developer_ids.includes(developerId)
                ? previous.developer_ids.filter((id) => id !== developerId)
                : [...previous.developer_ids, developerId],
        }));
    };

    const handleUpdateProject = async (event) => {
        event.preventDefault();
        setEditError("");
        if (!editFormData.name.trim()) return setEditError("Please enter the project name.");
        if (!editFormData.reviewer_id) return setEditError("Please select a Reviewer.");
        if (!editFormData.approver_id) return setEditError("Please select an Approver.");
        if (!editFormData.release_manager_id) return setEditError("Please select a Release Manager.");
        if (editFormData.developer_ids.length === 0) return setEditError("Please select at least one Developer.");

        try {
            setSavingProject(true);
            const response = await api.put(`/projects/${editingProject.id}`, {
                name: editFormData.name.trim(),
                reviewer_id: editFormData.reviewer_id,
                approver_id: editFormData.approver_id,
                release_manager_id: editFormData.release_manager_id,
                developer_ids: editFormData.developer_ids,
            });
            setShowEditModal(false);
            setEditingProject(null);
            setEditFormData(initialForm);
            await fetchData();
            alert(response.data.message || "Project updated successfully.");
        } catch (err) {
            setEditError(err.response?.data?.detail || "Unable to update project. Please try again.");
        } finally {
            setSavingProject(false);
        }
    };

    // Activate or deactivate a project using the existing status endpoint
    const handleToggleStatus = async (project) => {
        const nextStatus = !project.is_active;
        const action = nextStatus ? "activate" : "deactivate";
        if (!window.confirm(`Are you sure you want to ${action} \"${project.name}\"?`)) return;
        try {
            setUpdatingStatusId(project.id);
            const response = await api.patch(`/projects/${project.id}/status`, null, {
                params: { is_active: nextStatus },
            });
            setProjects((previous) => previous.map((item) =>
                item.id === project.id ? { ...item, is_active: response.data.is_active } : item
            ));
            setSelectedProject((previous) => previous?.id === project.id
                ? { ...previous, is_active: response.data.is_active } : previous
            );
        } catch (err) {
            alert(err.response?.data?.detail || `Unable to ${action} project.`);
        } finally {
            setUpdatingStatusId(null);
        }
    };

    // Permanently delete a project using the existing DELETE endpoint
    const handleDeleteProject = async (project) => {
        if (!window.confirm(`Permanently delete \"${project.name}\"? This action cannot be undone.`)) return;
        try {
            setDeletingProjectId(project.id);
            const response = await api.delete(`/projects/${project.id}`);
            setProjects((previous) => previous.filter((item) => item.id !== project.id));
            if (selectedProject?.id === project.id) {
                setSelectedProject(null);
                setShowDetailsModal(false);
            }
            alert(response.data.message || "Project deleted successfully.");
        } catch (err) {
            const message = err.response?.data?.detail ||
                (err.response?.status === 409
                    ? "This project has linked change requests or deployments and cannot be deleted."
                    : "Unable to delete project. Please try again.");
            alert(message);
        } finally {
            setDeletingProjectId(null);
        }
    };

    return (
        <div className="project-management">

            {/* Page Header */}
            <div className="project-management-header">
                <div>
                    <span className="project-management-label">
                        PROJECT WORKSPACE
                    </span>
                    <h2>Project Management</h2>
                    <p>
                        Create projects and manage assigned project teams.
                    </p>
                </div>

                <div className="project-header-actions">
                    <button
                        className="project-refresh-btn"
                        onClick={fetchData}
                        disabled={loading}
                    >
                        <i className="bi bi-arrow-clockwise"></i>
                        Refresh
                    </button>

                    <button
                        className="project-create-btn"
                        onClick={openCreateModal}
                    >
                        <i className="bi bi-plus-lg"></i>
                        Create Project
                    </button>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="project-summary-grid">
                <div className="project-summary-card">
                    <div className="project-summary-icon total-projects-icon">
                        <i className="bi bi-kanban"></i>
                    </div>
                    <div>
                        <p>Total Projects</p>
                        <h3>{projects.length}</h3>
                    </div>
                </div>

                <div className="project-summary-card">
                    <div className="project-summary-icon active-projects-icon">
                        <i className="bi bi-check-circle"></i>
                    </div>
                    <div>
                        <p>Active Projects</p>
                        <h3>
                            {projects.filter((project) => project.is_active).length}
                        </h3>
                    </div>
                </div>

                <div className="project-summary-card">
                    <div className="project-summary-icon inactive-projects-icon">
                        <i className="bi bi-pause-circle"></i>
                    </div>
                    <div>
                        <p>Inactive Projects</p>
                        <h3>
                            {projects.filter((project) => !project.is_active).length}
                        </h3>
                    </div>
                </div>
            </div>

            {/* Project Cards Section */}
            <div className="project-cards-section">
                <div className="project-cards-header">
                    <div>
                        <h3>All Projects</h3>
                        <p>Browse projects and manage their assigned teams.</p>
                    </div>

                    <div className="project-search-box">
                        <i className="bi bi-search"></i>
                        <input
                            type="text"
                            placeholder="Search projects..."
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />
                    </div>
                </div>

                {loading ? (
                    <div className="project-loading">
                        <div className="spinner-border text-primary"></div>
                        <p>Loading projects...</p>
                    </div>
                ) : error ? (
                    <div className="project-error">
                        <i className="bi bi-exclamation-circle"></i>
                        <p>{error}</p>
                        <button onClick={fetchData}>Try Again</button>
                    </div>
                ) : filteredProjects.length === 0 ? (
                    <div className="project-empty">
                        <i className="bi bi-folder2-open"></i>
                        <h4>No Projects Found</h4>
                        <p>
                            {search
                                ? "No projects match your search."
                                : "Create your first project to get started."}
                        </p>
                    </div>
                ) : (
                    <div className="project-card-grid">
                        {filteredProjects.map((project) => (
                            <div className="project-card" key={project.id}>

                                <div className="project-card-top">
                                    <div className="project-card-icon">
                                        <i className="bi bi-folder2"></i>
                                    </div>

                                    <span
                                        className={`project-status ${
                                            project.is_active
                                                ? "project-status-active"
                                                : "project-status-inactive"
                                        }`}
                                    >
                                        {project.is_active ? "Active" : "Inactive"}
                                    </span>
                                </div>

                                <div className="project-card-content">
                                    <h4>{project.name}</h4>
                                    <p className="project-card-id">
                                        Project ID: {project.id}
                                    </p>

                                    <div className="project-card-team">
                                        <div className="project-team-item">
                                            <i className="bi bi-code-slash"></i>
                                            <span>
                                                {project.developer_ids?.length || 0} Developer(s)
                                            </span>
                                        </div>

                                        <div className="project-team-item">
                                            <i className="bi bi-person-check"></i>
                                            <span>
                                                Reviewer: {getUserName(project.reviewer_id)}
                                            </span>
                                        </div>

                                        <div className="project-team-item">
                                            <i className="bi bi-person-badge"></i>
                                            <span>
                                                Approver: {getUserName(project.approver_id)}
                                            </span>
                                        </div>

                                        <div className="project-team-item">
                                            <i className="bi bi-rocket-takeoff"></i>
                                            <span>
                                                Release Manager: {getUserName(project.release_manager_id)}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="project-card-actions project-card-actions-expanded">
                                    <button type="button" className="project-view-btn" onClick={() => handleViewDetails(project)}>
                                        <i className="bi bi-eye"></i> View Details
                                    </button>
                                    <button type="button" className="project-edit-btn" onClick={() => openEditModal(project)}
                                        disabled={updatingStatusId === project.id || deletingProjectId === project.id}>
                                        <i className="bi bi-pencil-square"></i> Update
                                    </button>
                                    <button type="button" className={`project-toggle-btn ${project.is_active ? "deactivate" : "activate"}`}
                                        onClick={() => handleToggleStatus(project)}
                                        disabled={updatingStatusId === project.id || deletingProjectId === project.id}>
                                        {updatingStatusId === project.id ? <span className="spinner-border spinner-border-sm"></span>
                                            : <i className={`bi ${project.is_active ? "bi-pause-circle" : "bi-play-circle"}`}></i>}
                                        {project.is_active ? "Deactivate" : "Activate"}
                                    </button>
                                    <button type="button" className="project-delete-btn" onClick={() => handleDeleteProject(project)}
                                        disabled={deletingProjectId === project.id || updatingStatusId === project.id}>
                                        {deletingProjectId === project.id ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-trash3"></i>}
                                        Delete
                                    </button>
                                </div>

                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Create Project Modal */}
            {showCreateModal && (
                <div className="project-modal-overlay">
                    <div className="project-modal">

                        <div className="project-modal-header">
                            <div>
                                <span className="project-modal-label">
                                    PROJECT WORKSPACE
                                </span>
                                <h3>Create New Project</h3>
                                <p>Enter project details and assign your team.</p>
                            </div>

                            <button
                                type="button"
                                className="project-modal-close"
                                onClick={closeCreateModal}
                                disabled={creatingProject}
                            >
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>

                        <form onSubmit={handleCreateProject}>
                            <div className="project-modal-body">

                                {createError && (
                                    <div className="project-form-error">
                                        <i className="bi bi-exclamation-circle"></i>
                                        {createError}
                                    </div>
                                )}

                                {createSuccess && (
                                    <div className="project-form-success">
                                        <i className="bi bi-check-circle"></i>
                                        {createSuccess}
                                    </div>
                                )}

                                <div className="project-form-group">
                                    <label>
                                        Project Name <span>*</span>
                                    </label>
                                    <input
                                        type="text"
                                        name="name"
                                        placeholder="Enter project name"
                                        value={formData.name}
                                        onChange={handleFormChange}
                                        maxLength={150}
                                        disabled={creatingProject}
                                    />
                                </div>

                                <div className="project-form-row">
                                    <div className="project-form-group">
                                        <label>
                                            Reviewer <span>*</span>
                                        </label>
                                        <select
                                            name="reviewer_id"
                                            value={formData.reviewer_id}
                                            onChange={handleFormChange}
                                            disabled={creatingProject}
                                        >
                                            <option value="">Select Reviewer</option>
                                            {reviewers.map((user) => (
                                                <option key={user.id} value={user.id}>
                                                    {user.name}
                                                </option>
                                            ))}
                                        </select>
                                        {reviewers.length === 0 && (
                                            <small>No active Reviewers available.</small>
                                        )}
                                    </div>

                                    <div className="project-form-group">
                                        <label>
                                            Approver <span>*</span>
                                        </label>
                                        <select
                                            name="approver_id"
                                            value={formData.approver_id}
                                            onChange={handleFormChange}
                                            disabled={creatingProject}
                                        >
                                            <option value="">Select Approver</option>
                                            {approvers.map((user) => (
                                                <option key={user.id} value={user.id}>
                                                    {user.name}
                                                </option>
                                            ))}
                                        </select>
                                        {approvers.length === 0 && (
                                            <small>No active Approvers available.</small>
                                        )}
                                    </div>
                                </div>

                                <div className="project-form-group">
                                    <label>
                                        Release Manager <span>*</span>
                                    </label>
                                    <select
                                        name="release_manager_id"
                                        value={formData.release_manager_id}
                                        onChange={handleFormChange}
                                        disabled={creatingProject}
                                    >
                                        <option value="">Select Release Manager</option>
                                        {releaseManagers.map((user) => (
                                            <option key={user.id} value={user.id}>
                                                {user.name}
                                            </option>
                                        ))}
                                    </select>
                                    {releaseManagers.length === 0 && (
                                        <small>No active Release Managers available.</small>
                                    )}
                                </div>

                                {/* Developer Checkbox Selection */}
                                <div className="project-form-group">
                                    <div className="project-developer-heading">
                                        <label>
                                            Assign Developers <span>*</span>
                                        </label>
                                        <span>
                                            {formData.developer_ids.length} selected
                                        </span>
                                    </div>

                                    <div className="project-developer-options">
                                        {developers.length === 0 ? (
                                            <p className="project-no-developers">
                                                No active Developers available.
                                            </p>
                                        ) : (
                                            developers.map((user) => (
                                                <label
                                                    className={`project-developer-option ${
                                                        formData.developer_ids.includes(String(user.id))
                                                            ? "selected"
                                                            : ""
                                                    }`}
                                                    key={user.id}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={formData.developer_ids.includes(String(user.id))}
                                                        onChange={() =>
                                                            handleDeveloperChange(String(user.id))
                                                        }
                                                        disabled={creatingProject}
                                                    />

                                                    <span className="project-custom-checkbox">
                                                        <i className="bi bi-check"></i>
                                                    </span>

                                                    <span className="project-developer-info">
                                                        <strong>{user.name}</strong>
                                                        <small>{user.email}</small>
                                                    </span>
                                                </label>
                                            ))
                                        )}
                                    </div>

                                    <small>
                                        Select one or more developers for this project.
                                    </small>
                                </div>

                            </div>

                            {/* Always visible modal footer */}
                            <div className="project-modal-footer">
                                <button
                                    type="button"
                                    className="project-cancel-btn"
                                    onClick={closeCreateModal}
                                    disabled={creatingProject}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="project-submit-btn"
                                    disabled={creatingProject}
                                >
                                    {creatingProject ? (
                                        <>
                                            <span className="spinner-border spinner-border-sm"></span>
                                            Creating...
                                        </>
                                    ) : (
                                        <>
                                            <i className="bi bi-plus-lg"></i>
                                            Create Project
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>

                    </div>
                </div>
            )}

            {/* Update Project Modal */}
            {showEditModal && (
                <div className="project-modal-overlay">
                    <div className="project-modal">

                        <div className="project-modal-header">
                            <div>
                                <span className="project-modal-label">
                                    PROJECT WORKSPACE
                                </span>
                                <h3>Update Project</h3>
                                <p>Update project details and assigned team.</p>
                            </div>

                            <button
                                type="button"
                                className="project-modal-close"
                                onClick={closeEditModal}
                                disabled={savingProject || loadingEditProject}
                            >
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>

                        <form onSubmit={handleUpdateProject}>
                            <div className="project-modal-body">

                                {editError && (
                                    <div className="project-form-error">
                                        <i className="bi bi-exclamation-circle"></i>
                                        {editError}
                                    </div>
                                )}

                                {loadingEditProject && <div className="project-loading"><div className="spinner-border text-primary"></div><p>Loading project details...</p></div>}

                                <div className="project-form-group">
                                    <label>
                                        Project Name <span>*</span>
                                    </label>
                                    <input
                                        type="text"
                                        name="name"
                                        placeholder="Enter project name"
                                        value={editFormData.name}
                                        onChange={handleEditFormChange}
                                        maxLength={150}
                                        disabled={savingProject || loadingEditProject}
                                    />
                                </div>

                                <div className="project-form-row">
                                    <div className="project-form-group">
                                        <label>
                                            Reviewer <span>*</span>
                                        </label>
                                        <select
                                            name="reviewer_id"
                                            value={editFormData.reviewer_id}
                                            onChange={handleEditFormChange}
                                            disabled={savingProject || loadingEditProject}
                                        >
                                            <option value="">Select Reviewer</option>
                                            {reviewers.map((user) => (
                                                <option key={user.id} value={user.id}>
                                                    {user.name}
                                                </option>
                                            ))}
                                        </select>
                                        {reviewers.length === 0 && (
                                            <small>No active Reviewers available.</small>
                                        )}
                                    </div>

                                    <div className="project-form-group">
                                        <label>
                                            Approver <span>*</span>
                                        </label>
                                        <select
                                            name="approver_id"
                                            value={editFormData.approver_id}
                                            onChange={handleEditFormChange}
                                            disabled={savingProject || loadingEditProject}
                                        >
                                            <option value="">Select Approver</option>
                                            {approvers.map((user) => (
                                                <option key={user.id} value={user.id}>
                                                    {user.name}
                                                </option>
                                            ))}
                                        </select>
                                        {approvers.length === 0 && (
                                            <small>No active Approvers available.</small>
                                        )}
                                    </div>
                                </div>

                                <div className="project-form-group">
                                    <label>
                                        Release Manager <span>*</span>
                                    </label>
                                    <select
                                        name="release_manager_id"
                                        value={editFormData.release_manager_id}
                                        onChange={handleEditFormChange}
                                        disabled={savingProject || loadingEditProject}
                                    >
                                        <option value="">Select Release Manager</option>
                                        {releaseManagers.map((user) => (
                                            <option key={user.id} value={user.id}>
                                                {user.name}
                                            </option>
                                        ))}
                                    </select>
                                    {releaseManagers.length === 0 && (
                                        <small>No active Release Managers available.</small>
                                    )}
                                </div>

                                {/* Developer Checkbox Selection */}
                                <div className="project-form-group">
                                    <div className="project-developer-heading">
                                        <label>
                                            Assign Developers <span>*</span>
                                        </label>
                                        <span>
                                            {editFormData.developer_ids.length} selected
                                        </span>
                                    </div>

                                    <div className="project-developer-options">
                                        {developers.length === 0 ? (
                                            <p className="project-no-developers">
                                                No active Developers available.
                                            </p>
                                        ) : (
                                            developers.map((user) => (
                                                <label
                                                    className={`project-developer-option ${
                                                        editFormData.developer_ids.includes(String(user.id))
                                                            ? "selected"
                                                            : ""
                                                    }`}
                                                    key={user.id}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={editFormData.developer_ids.includes(String(user.id))}
                                                        onChange={() =>
                                                            handleEditDeveloperChange(String(user.id))
                                                        }
                                                        disabled={savingProject || loadingEditProject}
                                                    />

                                                    <span className="project-custom-checkbox">
                                                        <i className="bi bi-check"></i>
                                                    </span>

                                                    <span className="project-developer-info">
                                                        <strong>{user.name}</strong>
                                                        <small>{user.email}</small>
                                                    </span>
                                                </label>
                                            ))
                                        )}
                                    </div>

                                    <small>
                                        Select one or more developers for this project.
                                    </small>
                                </div>

                            </div>

                            {/* Always visible modal footer */}
                            <div className="project-modal-footer">
                                <button
                                    type="button"
                                    className="project-cancel-btn"
                                    onClick={closeEditModal}
                                    disabled={savingProject || loadingEditProject}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="project-submit-btn"
                                    disabled={savingProject || loadingEditProject}
                                >
                                    {savingProject ? (
                                        <>
                                            <span className="spinner-border spinner-border-sm"></span>
                                            Saving...
                                        </>
                                    ) : (
                                        <>
                                            <i className="bi bi-plus-lg"></i>
                                            Save Changes
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>

                    </div>
                </div>
            )}



            {/* View Project Details Modal */}
            {showDetailsModal && selectedProject && (
                <div className="project-modal-overlay">
                    <div className="project-details-modal">

                        <div className="project-modal-header">
                            <div>
                                <span className="project-modal-label">
                                    PROJECT INFORMATION
                                </span>
                                <h3>{selectedProject.name}</h3>
                                <p>Project details and assigned team members.</p>
                            </div>

                            <button
                                type="button"
                                className="project-modal-close"
                                onClick={() => {
                                    setShowDetailsModal(false);
                                    setSelectedProject(null);
                                }}
                            >
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>

                        <div className="project-details-body">
                            <div className="project-details-status">
                                <span>Project Status</span>
                                <span
                                    className={`project-status ${
                                        selectedProject.is_active
                                            ? "project-status-active"
                                            : "project-status-inactive"
                                    }`}
                                >
                                    {selectedProject.is_active ? "Active" : "Inactive"}
                                </span>
                            </div>

                            <div className="project-detail-section">
                                <h4>
                                    <i className="bi bi-people"></i>
                                    Assigned Team
                                </h4>

                                <div className="project-detail-person">
                                    <div className="project-detail-person-icon">
                                        <i className="bi bi-code-slash"></i>
                                    </div>
                                    <div>
                                        <small>Developers</small>
                                        {(selectedProject.developers || []).length > 0 ? (
                                            selectedProject.developers.map((developer) => (
                                                <p key={developer.id}>
                                                    {developer.name || getUserName(developer.id)}
                                                    <span>{getUserEmail(developer.id)}</span>
                                                </p>
                                            ))
                                        ) : (
                                            <p>No developers assigned</p>
                                        )}
                                    </div>
                                </div>

                                <div className="project-detail-person">
                                    <div className="project-detail-person-icon">
                                        <i className="bi bi-person-check"></i>
                                    </div>
                                    <div>
                                        <small>Reviewer</small>
                                        <p>{selectedProject.reviewer?.name || getUserName(selectedProject.reviewer_id)}</p>
                                        <span>{getUserEmail(selectedProject.reviewer?.id || selectedProject.reviewer_id)}</span>
                                    </div>
                                </div>

                                <div className="project-detail-person">
                                    <div className="project-detail-person-icon">
                                        <i className="bi bi-person-badge"></i>
                                    </div>
                                    <div>
                                        <small>Approver</small>
                                        <p>{selectedProject.approver?.name || getUserName(selectedProject.approver_id)}</p>
                                        <span>{getUserEmail(selectedProject.approver?.id || selectedProject.approver_id)}</span>
                                    </div>
                                </div>

                                <div className="project-detail-person">
                                    <div className="project-detail-person-icon">
                                        <i className="bi bi-rocket-takeoff"></i>
                                    </div>
                                    <div>
                                        <small>Release Manager</small>
                                        <p>{selectedProject.release_manager?.name || getUserName(selectedProject.release_manager_id)}</p>
                                        <span>{getUserEmail(selectedProject.release_manager?.id || selectedProject.release_manager_id)}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="project-modal-footer">
                            <button
                                type="button"
                                className="project-cancel-btn"
                                onClick={() => {
                                    setShowDetailsModal(false);
                                    setSelectedProject(null);
                                }}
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

export default ProjectManagement;
