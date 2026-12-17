
import { useEffect, useState } from "react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import "../styles/UserManagement.css";

const initialForm = {
    name: "",
    email: "",
    password: "",
    role_ids: [],
};

function UserManagement() {
    const { user: currentUser } = useAuth();

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("ALL");
    const [updatingUserId, setUpdatingUserId] = useState(null);

    // Create user modal state
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [formData, setFormData] = useState(initialForm);
    const [creatingUser, setCreatingUser] = useState(false);
    const [createError, setCreateError] = useState("");
    const [createSuccess, setCreateSuccess] = useState("");
    const [availableRoles, setAvailableRoles] = useState([]);
    const [loadingRoles, setLoadingRoles] = useState(false);
    const [showRoleModal, setShowRoleModal] = useState(false);
    const [selectedRoleUser, setSelectedRoleUser] = useState(null);
    const [selectedRoleIds, setSelectedRoleIds] = useState([]);
    const [loadingUserRoles, setLoadingUserRoles] = useState(false);
    const [savingRoles, setSavingRoles] = useState(false);
    const [roleError, setRoleError] = useState("");

    const fetchUsers = async () => {
        try {
            setLoading(true);
            setError("");

            const response = await api.get("/auth/admin/users");

            const userList = Array.isArray(response.data)
                ? response.data
                : [];

            setUsers(userList);
        } catch (err) {
            console.error("Failed to fetch users:", err);
            setError(
                err.response?.data?.detail ||
                "Unable to load users. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    // Handle text input changes
    const handleFormChange = (event) => {
        const { name, value } = event.target;

        setFormData((previous) => ({
            ...previous,
            [name]: value,
        }));
    };

    // Handle role selection
    const handleRoleChange = (event) => {
        const selectedIds = Array.from(
            event.target.selectedOptions,
            (option) => option.value
        );

        setFormData((previous) => ({
            ...previous,
            role_ids: selectedIds,
        }));
    };

    // Open modal
    const openCreateModal = () => {
        setFormData(initialForm);
        setCreateError("");
        setCreateSuccess("");
        setShowCreateModal(true);
    };

    // Close modal
    const closeCreateModal = () => {
        if (creatingUser) return;

        setShowCreateModal(false);
        setFormData(initialForm);
        setCreateError("");
    };

    // Load all assignable roles (Admin role cannot be assigned via the API)
    const fetchAvailableRoles = async () => {
        try {
            setLoadingRoles(true);

            const response = await api.get("/roles/");

            const roleList = Array.isArray(response.data)
                ? response.data
                : [];

            setAvailableRoles(
                roleList
                    .filter((role) => role.code !== "ADMIN")
                    .map((role) => ({
                        id: String(role.id),
                        code: role.code,
                        name: role.name,
                    }))
            );
        } catch (err) {
            console.error("Failed to fetch available roles:", err);
        } finally {
            setLoadingRoles(false);
        }
    };

    const openRoleModal = async (selectedUser) => {
        setSelectedRoleUser(selectedUser);
        setSelectedRoleIds([]);
        setRoleError("");
        setShowRoleModal(true);

        try {
            setLoadingUserRoles(true);

            const response = await api.get(
                `/auth/admin/users/${selectedUser.id}/roles`
            );

            const currentRoleIds = (response.data.roles || []).map(
                (role) => String(role.role_id)
            );

            setSelectedRoleIds(currentRoleIds);
        } catch (err) {
            console.error("Failed to fetch user roles:", err);

            setRoleError(
                err.response?.data?.detail ||
                "Unable to load this user's roles."
            );
        } finally {
            setLoadingUserRoles(false);
        }
    };

    const handleEditRoleChange = (event) => {
        const selectedIds = Array.from(
            event.target.selectedOptions,
            (option) => option.value
        );

        setSelectedRoleIds(selectedIds);
    };

    const closeRoleModal = () => {
        if (savingRoles) return;

        setShowRoleModal(false);
        setSelectedRoleUser(null);
        setSelectedRoleIds([]);
        setRoleError("");
    };

    useEffect(() => {
        fetchUsers();
        fetchAvailableRoles();
    }, []);

    // Create new user
    const handleCreateUser = async (event) => {
        event.preventDefault();

        setCreateError("");

        if (formData.role_ids.length === 0) {
            setCreateError("Please select at least one role.");
            return;
        }

        try {
            setCreatingUser(true);

            // Create user with the first selected role
            const response = await api.post("/auth/admin/create-user", {
                name: formData.name.trim(),
                email: formData.email.trim().toLowerCase(),
                password: formData.password,
                role_id: formData.role_ids[0],
            });

            const newUserId = response.data.id;

            // Assign remaining selected roles
            const additionalRoleIds = formData.role_ids.slice(1);

            if (additionalRoleIds.length > 0) {
                try {
                    await api.post(
                        `/auth/admin/users/${newUserId}/roles/add`,
                        {
                            add_role_ids: additionalRoleIds,
                        }
                    );
                } catch (roleError) {
                    console.error("Additional role assignment failed:", roleError);

                    setCreateError(
                        "User was created, but assigning additional roles failed. Please check the user account."
                    );

                    await fetchUsers();
                    return;
                }
            }

            setShowCreateModal(false);
            setFormData(initialForm);

            await fetchUsers();

            window.alert("User created successfully!");
        } catch (err) {
            console.error("Failed to create user:", err);

            setCreateError(
                err.response?.data?.detail ||
                "Unable to create user. Please try again."
            );
        } finally {
            setCreatingUser(false);
        }
    };

    // Activate / Deactivate user
    const handleStatusChange = async (selectedUser) => {
        const newStatus = !selectedUser.is_active;
        const action = newStatus ? "activate" : "deactivate";

        if (
            !window.confirm(
                `Are you sure you want to ${action} ${selectedUser.name}?`
            )
        ) {
            return;
        }

        try {
            setUpdatingUserId(selectedUser.id);

            await api.patch(
                `/auth/admin/users/${selectedUser.id}/status`,
                { is_active: newStatus }
            );

            setUsers((previousUsers) =>
                previousUsers.map((item) =>
                    item.id === selectedUser.id
                        ? { ...item, is_active: newStatus }
                        : item
                )
            );
        } catch (err) {
            console.error("Failed to update user status:", err);

            window.alert(
                err.response?.data?.detail ||
                "Unable to update user status."
            );
        } finally {
            setUpdatingUserId(null);
        }
    };

    // Search and filter
    const filteredUsers = users.filter((item) => {
        const searchValue = search.trim().toLowerCase();

        const matchesSearch =
            item.name?.toLowerCase().includes(searchValue) ||
            item.email?.toLowerCase().includes(searchValue);

        const matchesStatus =
            statusFilter === "ALL" ||
            (statusFilter === "ACTIVE" && item.is_active) ||
            (statusFilter === "INACTIVE" && !item.is_active);

        return matchesSearch && matchesStatus;
    });

    const handleUpdateUserRoles = async (event) => {
        event.preventDefault();

        setRoleError("");

        if (selectedRoleIds.length === 0) {
            setRoleError("A user must have at least one role.");
            return;
        }

        try {
            setSavingRoles(true);

            await api.put(
                `/auth/admin/users/${selectedRoleUser.id}/roles`,
                {
                    role_ids: selectedRoleIds,
                }
            );

            const selectedRoleCodes = availableRoles
                .filter((role) => selectedRoleIds.includes(role.id))
                .map((role) => role.code);

            setUsers((previousUsers) =>
                previousUsers.map((item) =>
                    item.id === selectedRoleUser.id
                        ? { ...item, roles: selectedRoleCodes }
                        : item
                )
            );

            setShowRoleModal(false);
            setSelectedRoleUser(null);
            setSelectedRoleIds([]);

            window.alert(
                "User roles updated successfully. The user must log in again."
            );
        } catch (err) {
            console.error("Failed to update user roles:", err);

            setRoleError(
                err.response?.data?.detail ||
                "Unable to update user roles. Please try again."
            );
        } finally {
            setSavingRoles(false);
        }
    };

    const activeUsers = users.filter((item) => item.is_active).length;
    const inactiveUsers = users.length - activeUsers;

    const getInitials = (name) =>
        (name || "U")
            .split(" ")
            .filter(Boolean)
            .map((word) => word[0])
            .join("")
            .slice(0, 2)
            .toUpperCase();

    const formatRole = (role) =>
        String(role || "")
            .toLowerCase()
            .split("_")
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
            .join(" ");

    return (
        <div className="user-management">

            {/* Page Header */}
            <div className="user-management-header">
                <div>
                    <span className="user-management-label">
                        ADMINISTRATION
                    </span>

                    <h2>User Management</h2>

                    <p>View and manage ECRMS user accounts.</p>
                </div>

                <div className="user-header-actions">

                    <button
                        className="user-create-btn"
                        onClick={openCreateModal}
                        type="button"
                    >
                        <i className="bi bi-plus-lg"></i>
                        Create New User
                    </button>

                    <button
                        className="user-refresh-btn"
                        onClick={fetchUsers}
                        disabled={loading}
                        type="button"
                    >
                        <i className="bi bi-arrow-clockwise"></i>
                        Refresh
                    </button>

                </div>
            </div>

            {/* Summary Cards */}
            <div className="user-summary-grid">

                <div className="user-summary-card">
                    <div className="user-summary-icon total-users-icon">
                        <i className="bi bi-people"></i>
                    </div>
                    <div>
                        <p>Total Users</p>
                        <h3>{loading ? "..." : users.length}</h3>
                    </div>
                </div>

                <div className="user-summary-card">
                    <div className="user-summary-icon active-users-icon">
                        <i className="bi bi-person-check"></i>
                    </div>
                    <div>
                        <p>Active Users</p>
                        <h3>{loading ? "..." : activeUsers}</h3>
                    </div>
                </div>

                <div className="user-summary-card">
                    <div className="user-summary-icon inactive-users-icon">
                        <i className="bi bi-person-x"></i>
                    </div>
                    <div>
                        <p>Inactive Users</p>
                        <h3>{loading ? "..." : inactiveUsers}</h3>
                    </div>
                </div>

            </div>

            {/* Users Table */}
            <section className="user-management-section">

                <div className="user-table-heading">
                    <div>
                        <h4>All Users</h4>
                        <p>Manage registered user accounts and roles.</p>
                    </div>

                    <span className="user-result-count">
                        {filteredUsers.length} users
                    </span>
                </div>

                {/* Search and Filter */}
                <div className="user-table-controls">

                    <div className="user-search-box">
                        <i className="bi bi-search"></i>

                        <input
                            type="text"
                            placeholder="Search by name or email..."
                            value={search}
                            onChange={(event) =>
                                setSearch(event.target.value)
                            }
                        />
                    </div>

                    <select
                        value={statusFilter}
                        onChange={(event) =>
                            setStatusFilter(event.target.value)
                        }
                        className="user-status-filter"
                    >
                        <option value="ALL">All Users</option>
                        <option value="ACTIVE">Active</option>
                        <option value="INACTIVE">Inactive</option>
                    </select>

                </div>

                {loading ? (
                    <div className="user-table-state">
                        <div className="spinner-border text-primary"></div>
                        <p>Loading users...</p>
                    </div>
                ) : error ? (
                    <div className="user-table-error">
                        <i className="bi bi-exclamation-circle"></i>
                        <p>{error}</p>
                        <button onClick={fetchUsers}>Try Again</button>
                    </div>
                ) : filteredUsers.length === 0 ? (
                    <div className="user-table-state">
                        <i className="bi bi-people"></i>
                        <h5>No Users Found</h5>
                        <p>Try changing your search or status filter.</p>
                    </div>
                ) : (
                    <div className="user-table-wrapper">
                        <table className="user-table">

                            <thead>
                                <tr>
                                    <th>User</th>
                                    <th>Email</th>
                                    <th>Assigned Roles</th>
                                    <th>Status</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredUsers.map((item) => {
                                    const isAdminAccount = (item.roles || []).includes("ADMIN");
                                    const isCurrentUser =
                                        Boolean(currentUser?.id) &&
                                        String(currentUser.id) === String(item.id);

                                    return (
                                        <tr key={item.id}>

                                            <td>
                                                <div className="user-table-profile">
                                                    {item.profile_image ? (
                                                        <img
                                                            src={item.profile_image}
                                                            alt={item.name}
                                                        />
                                                    ) : (
                                                        <div className="user-table-avatar">
                                                            {getInitials(item.name)}
                                                        </div>
                                                    )}

                                                    <div>
                                                        <strong>{item.name}</strong>

                                                        {isCurrentUser && (
                                                            <span className="you-label">
                                                                You
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>

                                            <td className="user-email">
                                                {item.email}
                                            </td>

                                            <td>
                                                <div className="user-role-list">
                                                    {(item.roles || []).map(
                                                        (role) => (
                                                            <span
                                                                className="user-role-badge"
                                                                key={role}
                                                            >
                                                                {formatRole(role)}
                                                            </span>
                                                        )
                                                    )}
                                                </div>
                                            </td>

                                            <td>
                                                <span
                                                    className={`user-account-status ${item.is_active
                                                        ? "user-active"
                                                        : "user-inactive"
                                                        }`}
                                                >
                                                    {item.is_active
                                                        ? "Active"
                                                        : "Inactive"}
                                                </span>
                                            </td>

                                            <td>
                                                <button
                                                    className={`user-status-action ${item.is_active
                                                        ? "deactivate-user-btn"
                                                        : "activate-user-btn"
                                                        }`}
                                                    disabled={
                                                        isCurrentUser ||
                                                        updatingUserId === item.id
                                                    }
                                                    title={
                                                        isCurrentUser
                                                            ? "You cannot deactivate your own account"
                                                            : ""
                                                    }
                                                    onClick={() =>
                                                        handleStatusChange(item)
                                                    }
                                                >
                                                    {updatingUserId === item.id
                                                        ? "Updating..."
                                                        : item.is_active
                                                            ? "Deactivate"
                                                            : "Activate"}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="user-status-action"
                                                    onClick={() => openRoleModal(item)}
                                                    disabled={isCurrentUser || isAdminAccount}
                                                    title={
                                                        isCurrentUser
                                                            ? "You cannot change your own roles"
                                                            : isAdminAccount
                                                                ? "Admin account roles cannot be changed here"
                                                                : "Change user roles"
                                                    }
                                                >
                                                    <i className="bi bi-person-gear"></i>
                                                    Edit Roles
                                                </button>
                                            </td>

                                        </tr>
                                    );
                                })}
                            </tbody>

                        </table>
                    </div>
                )}

            </section>

            {/* Create User Modal */}
            {showCreateModal && (
                <div
                    className="create-user-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeCreateModal();
                        }
                    }}
                >
                    <div
                        className="create-user-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="create-user-title"
                    >

                        <div className="create-user-modal-header">
                            <div>
                                <span>USER MANAGEMENT</span>
                                <h3 id="create-user-title">
                                    Create New User
                                </h3>
                                <p>Add a new user to the ECRMS system.</p>
                            </div>

                            <button
                                type="button"
                                className="create-user-close"
                                onClick={closeCreateModal}
                                disabled={creatingUser}
                                aria-label="Close modal"
                            >
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>

                        <form onSubmit={handleCreateUser}>

                            <div className="create-user-modal-body">

                                {createError && (
                                    <div className="create-user-error">
                                        <i className="bi bi-exclamation-circle"></i>
                                        {createError}
                                    </div>
                                )}

                                <div className="create-user-field">
                                    <label htmlFor="new-user-name">
                                        Full Name
                                    </label>

                                    <input
                                        id="new-user-name"
                                        type="text"
                                        name="name"
                                        placeholder="Enter full name"
                                        value={formData.name}
                                        onChange={handleFormChange}
                                        required
                                    />
                                </div>

                                <div className="create-user-field">
                                    <label htmlFor="new-user-email">
                                        Email Address
                                    </label>

                                    <input
                                        id="new-user-email"
                                        type="email"
                                        name="email"
                                        placeholder="Enter email address"
                                        value={formData.email}
                                        onChange={handleFormChange}
                                        required
                                    />
                                </div>

                                <div className="create-user-field">
                                    <label htmlFor="new-user-password">
                                        Password
                                    </label>

                                    <input
                                        id="new-user-password"
                                        type="password"
                                        name="password"
                                        placeholder="Enter password"
                                        value={formData.password}
                                        onChange={handleFormChange}
                                        required
                                        autoComplete="new-password"
                                    />
                                </div>
                                <div className="create-user-field">
                                    <label htmlFor="new-user-roles">
                                        Assign Roles
                                    </label>

                                    <select
                                        id="new-user-roles"
                                        className="create-user-role-select"
                                        multiple
                                        value={formData.role_ids}
                                        onChange={handleRoleChange}
                                        disabled={loadingRoles || creatingUser}
                                    >
                                        {availableRoles.map((role) => (
                                            <option key={role.id} value={role.id}>
                                                {role.name} ({role.code})
                                            </option>
                                        ))}
                                    </select>

                                    <small>
                                        {loadingRoles
                                            ? "Loading available roles..."
                                            : "Hold Ctrl (Windows) or Command (Mac) to select multiple roles."}
                                    </small>

                                    {formData.role_ids.length > 0 && (
                                        <div className="selected-role-count">
                                            {formData.role_ids.length} role(s) selected
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="create-user-modal-footer">

                                <button
                                    type="button"
                                    className="create-user-cancel-btn"
                                    onClick={closeCreateModal}
                                    disabled={creatingUser}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="create-user-submit-btn"
                                    disabled={creatingUser}
                                >
                                    {creatingUser ? (
                                        <>
                                            <span className="spinner-border spinner-border-sm"></span>
                                            Creating...
                                        </>
                                    ) : (
                                        <>
                                            <i className="bi bi-person-plus"></i>
                                            Create User
                                        </>
                                    )}
                                </button>

                            </div>

                        </form>

                    </div>
                </div>
            )}

            {/* Edit User Roles Modal */}
            {showRoleModal && (
                <div
                    className="create-user-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeRoleModal();
                        }
                    }}
                >
                    <div
                        className="create-user-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="edit-roles-title"
                    >
                        <div className="create-user-modal-header">
                            <div>
                                <span>USER MANAGEMENT</span>

                                <h3 id="edit-roles-title">
                                    Edit User Roles
                                </h3>

                                <p>
                                    Update assigned roles for{" "}
                                    <strong>{selectedRoleUser?.name}</strong>.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="create-user-close"
                                onClick={closeRoleModal}
                                disabled={savingRoles}
                                aria-label="Close modal"
                            >
                                <i className="bi bi-x-lg"></i>
                            </button>
                        </div>

                        <form onSubmit={handleUpdateUserRoles}>
                            <div className="create-user-modal-body">

                                {roleError && (
                                    <div className="create-user-error">
                                        <i className="bi bi-exclamation-circle"></i>
                                        {roleError}
                                    </div>
                                )}

                                <div className="create-user-field">
                                    <label htmlFor="edit-user-roles">
                                        Assign Roles
                                    </label>

                                    {loadingUserRoles ? (
                                        <div className="user-table-state">
                                            <div className="spinner-border text-primary"></div>
                                            <p>Loading assigned roles...</p>
                                        </div>
                                    ) : (
                                        <select
                                            id="edit-user-roles"
                                            className="create-user-role-select"
                                            multiple
                                            value={selectedRoleIds}
                                            onChange={handleEditRoleChange}
                                            disabled={savingRoles}
                                        >
                                            {availableRoles.map((role) => (
                                                <option
                                                    key={role.id}
                                                    value={role.id}
                                                >
                                                    {role.name} ({role.code})
                                                </option>
                                            ))}
                                        </select>
                                    )}

                                    <small>
                                        Hold Ctrl (Windows) or Command (Mac)
                                        to select multiple roles.
                                    </small>

                                    {!loadingUserRoles && (
                                        <div className="selected-role-count">
                                            {selectedRoleIds.length} role(s) selected
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="create-user-modal-footer">

                                <button
                                    type="button"
                                    className="create-user-cancel-btn"
                                    onClick={closeRoleModal}
                                    disabled={savingRoles}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="create-user-submit-btn"
                                    disabled={
                                        savingRoles ||
                                        loadingUserRoles ||
                                        selectedRoleIds.length === 0
                                    }
                                >
                                    {savingRoles ? (
                                        <>
                                            <span className="spinner-border spinner-border-sm"></span>
                                            Saving...
                                        </>
                                    ) : (
                                        <>
                                            <i className="bi bi-check-lg"></i>
                                            Save Roles
                                        </>
                                    )}
                                </button>

                            </div>
                        </form>
                    </div>
                </div>
            )}

        </div>
    );
}

export default UserManagement;
