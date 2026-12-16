
import { useAuth } from "../context/AuthContext";
import { useRole } from "../context/RoleContext";
import { Navigate } from "react-router-dom";

import AdminDashboard from "../pages/dashboards/AdminDashboard";
import DeveloperDashboard from "../pages/dashboards/DeveloperDashboard";
import ReleaseManagerDashboard from "../pages/dashboards/ReleaseManagerDashboard";
import ApproverDashboard from "../pages/dashboards/ApproverDashboard";
import ReviewerDashboard from "../pages/dashboards/ReviewerDashboard";

function RoleBasedDashboard() {
    const { user } = useAuth();
    const { activeRole, setActiveRole } = useRole();

    const dashboardComponents = {
        ADMIN: AdminDashboard,
        DEVELOPER: DeveloperDashboard,
        RELEASE_MANAGER: ReleaseManagerDashboard,
        APPROVER: ApproverDashboard,
        REVIEWER: ReviewerDashboard,
    };

    const roles = (user?.roles || []).map((role) =>
        role.trim().toUpperCase().replace(/[\s-]+/g, "_")
    );

    const availableRoles = [
        ...new Set(roles.filter((role) => dashboardComponents[role])),
    ];

    if (availableRoles.length === 0) {
        return <Navigate to="/unauthorized" replace />;
    }

    // Automatically select a role when the user has only one
    if (availableRoles.length === 1) {
        const Dashboard = dashboardComponents[availableRoles[0]];
        return <Dashboard />;
    }

    // Multiple roles: ask the user to select one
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

    const Dashboard = dashboardComponents[activeRole];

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

            <Dashboard />
        </div>
    );
}

export default RoleBasedDashboard;
