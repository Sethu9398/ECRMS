
import { useEffect, useState } from "react";
import api from "../services/api";
import "../styles/RoleManagement.css";

const RoleManagement = () => {
    const [roles, setRoles] = useState([]);
    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");

    const fetchRoleData = async () => {
        try {
            setLoading(true);
            setError("");

            const [rolesResponse, usersResponse] = await Promise.all([
                api.get("/roles/"),
                api.get("/auth/admin/users"),
            ]);

            setRoles(
                Array.isArray(rolesResponse.data)
                    ? rolesResponse.data
                    : []
            );

            setUsers(
                Array.isArray(usersResponse.data)
                    ? usersResponse.data
                    : []
            );
        } catch (err) {
            console.error("Failed to fetch role data:", err);

            setError(
                err.response?.data?.detail ||
                "Unable to load roles. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchRoleData();
    }, []);

    // Count users assigned to each role
    const getUserCount = (roleCode) => {
        return users.filter((user) =>
            (user.roles || []).includes(roleCode)
        ).length;
    };

    // Search roles
    const filteredRoles = roles.filter((role) => {
        const searchValue = search.trim().toLowerCase();

        return (
            role.name?.toLowerCase().includes(searchValue) ||
            role.code?.toLowerCase().includes(searchValue)
        );
    });

    return (
        <div className="role-management">

            {/* Page Header */}
            <div className="role-management-header">
                <div>
                    <span className="role-management-label">
                        ADMINISTRATION
                    </span>

                    <h2>Role Management</h2>

                    <p>
                        View all available roles and their assigned users.
                    </p>
                </div>

                <button
                    className="role-refresh-btn"
                    onClick={fetchRoleData}
                    disabled={loading}
                    type="button"
                >
                    <i className="bi bi-arrow-clockwise"></i>
                    Refresh
                </button>
            </div>

            {/* Summary Cards */}
            <div className="role-summary-grid">

                <div className="role-summary-card">
                    <div className="role-summary-icon total-roles-icon">
                        <i className="bi bi-shield-check"></i>
                    </div>

                    <div>
                        <p>Total Roles</p>
                        <h3>{loading ? "..." : roles.length}</h3>
                    </div>
                </div>

                <div className="role-summary-card">
                    <div className="role-summary-icon assigned-users-icon">
                        <i className="bi bi-people"></i>
                    </div>

                    <div>
                        <p>Total Users</p>
                        <h3>{loading ? "..." : users.length}</h3>
                    </div>
                </div>

            </div>

            {/* Roles Table */}
            <section className="role-management-section">

                <div className="role-table-heading">
                    <div>
                        <h4>All Roles</h4>
                        <p>
                            View available roles and the number of users
                            assigned to each role.
                        </p>
                    </div>

                    <span className="role-result-count">
                        {filteredRoles.length} roles
                    </span>
                </div>

                {/* Search */}
                <div className="role-table-controls">
                    <div className="role-search-box">
                        <i className="bi bi-search"></i>

                        <input
                            type="text"
                            placeholder="Search by role name or code..."
                            value={search}
                            onChange={(event) =>
                                setSearch(event.target.value)
                            }
                        />
                    </div>
                </div>

                {loading ? (
                    <div className="role-table-state">
                        <div className="spinner-border text-primary"></div>
                        <p>Loading roles...</p>
                    </div>
                ) : error ? (
                    <div className="role-table-error">
                        <i className="bi bi-exclamation-circle"></i>
                        <p>{error}</p>

                        <button onClick={fetchRoleData}>
                            Try Again
                        </button>
                    </div>
                ) : filteredRoles.length === 0 ? (
                    <div className="role-table-state">
                        <i className="bi bi-shield"></i>
                        <h5>No Roles Found</h5>
                        <p>Try changing your search.</p>
                    </div>
                ) : (
                    <div className="role-table-wrapper">
                        <table className="role-table">

                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Role Name</th>
                                    <th>Role Code</th>
                                    <th>Number of Users</th>
                                </tr>
                            </thead>

                            <tbody>
                                {filteredRoles.map((role, index) => {
                                    const userCount = getUserCount(role.code);

                                    return (
                                        <tr key={role.id}>
                                            <td>{index + 1}</td>

                                            <td>
                                                <div className="role-name-cell">
                                                    <div className="role-table-icon">
                                                        <i className="bi bi-shield-lock"></i>
                                                    </div>

                                                    <strong>{role.name}</strong>
                                                </div>
                                            </td>

                                            <td>
                                                <span className="role-code-badge">
                                                    {role.code}
                                                </span>
                                            </td>

                                            <td>
                                                <span className="role-user-count">
                                                    <i className="bi bi-people"></i>

                                                    {userCount}{" "}
                                                    {userCount === 1
                                                        ? "User"
                                                        : "Users"}
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>

                        </table>
                    </div>
                )}

            </section>
        </div>
    );
};

export default RoleManagement;
