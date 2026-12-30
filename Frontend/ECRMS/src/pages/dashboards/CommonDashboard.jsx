
import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import api from "../../services/api";
import "../../styles/CommonDashboard.css";

function CommonDashboard() {
    const { user } = useAuth();

    const roles = (user?.roles || []).map((role) =>
        role.trim().toUpperCase().replace(/[\s-]+/g, "_")
    );

    const isAdmin = roles.includes("ADMIN");
    const isDeveloper = roles.includes("DEVELOPER");
    const isReviewer = roles.includes("REVIEWER");
    const isApprover = roles.includes("APPROVER");
    const isReleaseManager = roles.includes("RELEASE_MANAGER");

    const [projects, setProjects] = useState([]);
    const [pendingReviews, setPendingReviews] = useState([]);
    const [pendingApprovals, setPendingApprovals] = useState([]);
    const [pendingDeployments, setPendingDeployments] = useState([]);
    const [totalUsers, setTotalUsers] = useState(null);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;

        const fetchDashboardData = async () => {
            setLoading(true);
            setError("");

            const requests = [];

            // Admin sees all projects.
            // Other roles see only their assigned projects.
            requests.push({
                key: "projects",
                request: api.get(
                    isAdmin ? "/projects/all" : "/projects/my-projects"
                ),
            });

            // Admin user count
            if (isAdmin) {
                requests.push({
                    key: "users",
                    request: api.get("/auth/admin/users"),
                });
            }

            // Reviewer pending work
            if (isReviewer) {
                requests.push({
                    key: "reviews",
                    request: api.get("/change-requests/review/pending"),
                });
            }

            // Approver pending work
            if (isApprover) {
                requests.push({
                    key: "approvals",
                    request: api.get("/change-requests/approval/pending"),
                });
            }

            // Release Manager pending work
            if (isReleaseManager) {
                requests.push({
                    key: "deployments",
                    request: api.get("/change-requests/deployment/pending"),
                });
            }

            try {
                const results = await Promise.allSettled(
                    requests.map((item) => item.request)
                );

                if (cancelled) return;

                let hasProjectError = false;

                results.forEach((result, index) => {
                    const key = requests[index].key;

                    if (result.status === "rejected") {
                        console.error(
                            `Failed to fetch ${key}:`,
                            result.reason
                        );

                        if (key === "projects") {
                            hasProjectError = true;
                        }

                        return;
                    }

                    const data = result.value.data;

                    switch (key) {
                        case "projects":
                            setProjects(Array.isArray(data) ? data : []);
                            break;

                        case "users":
                            setTotalUsers(
                                Array.isArray(data) ? data.length : 0
                            );
                            break;

                        case "reviews":
                            setPendingReviews(
                                data?.change_requests || []
                            );
                            break;

                        case "approvals":
                            setPendingApprovals(
                                data?.change_requests || []
                            );
                            break;

                        case "deployments":
                            setPendingDeployments(
                                data?.change_requests || []
                            );
                            break;

                        default:
                            break;
                    }
                });

                if (hasProjectError) {
                    setError("Unable to load project information.");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        if (user) {
            fetchDashboardData();
        } else {
            setLoading(false);
        }

        return () => {
            cancelled = true;
        };
    }, [user?.id, roles.join(",")]);

    const activeProjects = projects.filter(
        (project) => project.is_active
    ).length;

    const inactiveProjects = projects.length - activeProjects;

    const userName = user?.name || "User";

    const initials = userName
        .split(" ")
        .filter(Boolean)
        .map((word) => word[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

    const refreshDashboard = () => {
        // Trigger a refresh by reloading the dashboard data.
        window.location.reload();
    };

    const getRoleLabel = () => {
        const labels = {
            ADMIN: "Administrator",
            DEVELOPER: "Developer",
            REVIEWER: "Reviewer",
            APPROVER: "Approver",
            RELEASE_MANAGER: "Release Manager",
        };

        return roles.map((role) => labels[role] || role).join(" / ");
    };

    return (
        <div className="common-dashboard">

            {/* Welcome Section */}
            <div className="common-welcome">

                <div>
                    <span className="common-welcome-label">
                        ECRMS WORKSPACE
                    </span>

                    <h2>Welcome back, {userName}!</h2>

                    <p>
                        Manage your projects and role-based activities
                        from one place.
                    </p>

                    <span className="common-role-label">
                        {getRoleLabel()}
                    </span>
                </div>

                <div className="common-profile">
                    {user?.profile_image ? (
                        <img
                            src={user.profile_image}
                            alt="Profile"
                        />
                    ) : (
                        <div className="common-profile-placeholder">
                            {initials || "U"}
                        </div>
                    )}

                    <div>
                        <strong>{userName}</strong>
                        <span>{user?.email}</span>
                    </div>
                </div>

            </div>

            {/* Summary Cards */}
            <div className="common-summary-grid">

                <div className="common-summary-card">
                    <div className="common-summary-icon total">
                        <i class="bi bi-archive-fill"></i>
                    </div>

                    <div>
                        <p>{isAdmin ? "Total Projects" : "My Projects"}</p>
                        <h3>{loading ? "..." : projects.length}</h3>
                    </div>
                </div>

                <div className="common-summary-card">
                    <div className="common-summary-icon active">
                        <i class="bi bi-activity "></i>
                    </div>

                    <div>
                        <p>Active Projects</p>
                        <h3>{loading ? "..." : activeProjects}</h3>
                    </div>
                </div>

                <div className="common-summary-card">
                    <div className="common-summary-icon inactive">
                        <i class="bi bi-activity "></i>
                    </div>

                    <div>
                        <p>Inactive Projects</p>
                        <h3>{loading ? "..." : inactiveProjects}</h3>
                    </div>
                </div>

                {isAdmin && (
                    <div className="common-summary-card">
                        <div className="common-summary-icon users">
                            <i class="bi bi-people"></i>
                        </div>

                        <div>
                            <p>Total Users</p>
                            <h3>
                                {loading
                                    ? "..."
                                    : totalUsers === null
                                        ? "—"
                                        : totalUsers}
                            </h3>
                        </div>
                    </div>
                )}

                {isReviewer && (
                    <div className="common-summary-card">
                        <div className="common-summary-icon reviews">
                            <i class="bi bi-bucket"></i>
                        </div>

                        <div>
                            <p>Pending Reviews</p>
                            <h3>
                                {loading ? "..." : pendingReviews.length}
                            </h3>
                        </div>
                    </div>
                )}

                {isApprover && (
                    <div className="common-summary-card">
                        <div className="common-summary-icon approvals">
                            <i class="bi bi-bucket"></i>
                        </div>

                        <div>
                            <p>Pending Approvals</p>
                            <h3>
                                {loading ? "..." : pendingApprovals.length}
                            </h3>
                        </div>
                    </div>
                )}

                {isReleaseManager && (
                    <div className="common-summary-card">
                        <div className="common-summary-icon deployments">
                            <i class="bi bi-bucket"></i>
                        </div>

                        <div>
                            <p>Pending Deployments</p>
                            <h3>
                                {loading ? "..." : pendingDeployments.length}
                            </h3>
                        </div>
                    </div>
                )}

            </div>

            {/* Recent Projects */}
            <section className="common-section">

                <div className="common-section-header">
                    <div>
                        <h4>
                            {isAdmin ? "Recent Projects" : "My Recent Projects"}
                        </h4>
                        <p>Latest projects available to your account</p>
                    </div>

                    <button
                        className="common-refresh-button"
                        onClick={refreshDashboard}
                    >
                        Refresh
                    </button>
                </div>

                {loading ? (
                    <div className="common-state">
                        <div className="spinner-border text-primary"></div>
                        <p>Loading dashboard...</p>
                    </div>
                ) : error ? (
                    <div className="common-error">
                        {error}
                    </div>
                ) : projects.length === 0 ? (
                    <div className="common-state">
                        <h5>No Projects Found</h5>
                        <p>No projects are currently assigned to your account.</p>
                    </div>
                ) : (
                    <div className="common-project-list">

                        {/* Backend returns projects ordered by created_at desc,
                            so the first item is the most recently created one. */}
                        {projects.slice(0, 1).map((project) => (
                            <div
                                className="common-project-row"
                                key={project.id}
                            >
                                <div className="common-project-left">
                                    <div className="common-project-icon">
                                        <i class="bi bi-archive-fill"></i>
                                    </div>

                                    <div>
                                        <h5>{project.name}</h5>
                                        <span>
                                            Project ID: {project.id}
                                        </span>
                                    </div>
                                </div>

                                <div className="common-project-members">
                                    {project.developer_ids?.length || 0}
                                    {" "}Developers
                                </div>

                                <span
                                    className={`common-status ${project.is_active
                                            ? "common-status-active"
                                            : "common-status-inactive"
                                        }`}
                                >
                                    {project.is_active ? "Active" : "Inactive"}
                                </span>
                            </div>
                        ))}

                    </div>
                )}
            </section>

        </div>
    );
}

export default CommonDashboard;
