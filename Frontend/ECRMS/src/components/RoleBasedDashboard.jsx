
import { useAuth } from "../context/AuthContext";
import { useRole } from "../context/RoleContext";
import { Navigate } from "react-router-dom";

import CommonDashboard from "../pages/dashboards/CommonDashboard";

function RoleBasedDashboard() {
    const { user } = useAuth();
    const { activeRole, setActiveRole } = useRole();

    const supportedRoles = [
        "ADMIN",
        "DEVELOPER",
        "RELEASE_MANAGER",
        "APPROVER",
        "REVIEWER",
    ];

    const roles = (user?.roles || []).map((role) =>
        role.trim().toUpperCase().replace(/[\s-]+/g, "_")
    );

    const availableRoles = [
        ...new Set(roles.filter((role) => supportedRoles.includes(role))),
    ];

    if (availableRoles.length === 0) {
        return <Navigate to="/unauthorized" replace />;
    }

    // Automatically open the common dashboard for a single role
    if (availableRoles.length === 1) {
        return <CommonDashboard />;
    }

    // Ask the user to select a role when multiple roles are available
    if (!activeRole || !availableRoles.includes(activeRole)) {
        return (
            <div className="container py-4">
                <h2>Choose Your Dashboard</h2>
                <p>Select a role to continue.</p>

                <div className="row g-3 mt-3">
                    {availableRoles.map((role) => (
                        <div className="col-md-6 col-lg-4" key={role}>
                            <button
                                type="button"
                                className="btn btn-outline-primary w-100 p-4"
                                onClick={() => setActiveRole(role)}
                            >
                                <h5>{role.replace(/_/g, " ")}</h5>
                                Open Dashboard
                            </button>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div>
            <div className="d-flex justify-content-end mb-3">
                <button
                    type="button"
                    className="btn btn-outline-secondary"
                    onClick={() => setActiveRole(null)}
                >
                    Switch Role
                </button>
            </div>

            <CommonDashboard />
        </div>
    );
}

export default RoleBasedDashboard;

