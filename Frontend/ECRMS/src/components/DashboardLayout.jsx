
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import connectLogo from "../assets/logo.png";
import "../styles/DashboardLayout.css";

function DashboardLayout() {
    const [sidebarOpen, setSidebarOpen] = useState(false);

    const { user } = useAuth();

    const userName = user?.name || "User";
    const profileImage = user?.profile_image;

    // Normalize assigned roles (supports string and object role values)
    const userRoles = (Array.isArray(user?.roles) ? user.roles : [])
        .map((role) => {
            const roleName =
                typeof role === "string"
                    ? role
                    : role?.name || role?.role_name || role?.role;

            return typeof roleName === "string"
                ? roleName.trim().toUpperCase().replace(/[\s-]+/g, "_")
                : "";
        })
        .filter(Boolean);

    const initials = userName
        .split(" ")
        .filter(Boolean)
        .map((word) => word[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

    // Navigation items for each role
    const roleNavigation = {
        ADMIN: [
            { label: "Dashboard", path: "/" },
            { label: "User Management", path: "/users" },
            { label: "Role Management", path: "/roles" },
            { label: "Projects", path: "/projects" },
            { label: "Change Requests", path: "/change-requests" },
            { label: "Attachments", path: "/attachments" },
        ],

        DEVELOPER: [
            { label: "Dashboard", path: "/" },
            { label: "My Projects", path: "/my-projects" },
            { label: "Change Requests", path: "/developer/change-requests" },
        ],

        RELEASE_MANAGER: [
            { label: "Dashboard", path: "/" },
            { label: "Projects", path: "/my-projects" },
            { label: "Release Management", path: "/release-manager/deployments" },
            { label: "Change Requests", path: "/change-requests" },
            { label: "Attachments", path: "/attachments" },
        ],

        APPROVER: [
            { label: "Dashboard", path: "/" },
            { label: "Projects", path: "/my-projects" },
            { label: "Pending Approvals", path: "/approver/pending-requests" },
        ],

        REVIEWER: [
            { label: "Dashboard", path: "/" },
            { label: "Projects", path: "/my-projects" },
            { label: "Pending Reviews", path: "/reviewer/pending-reviews" },
            { label: "Approved Request", path: "/reviewer/approved-requests" },
        ],
    };

    // Get navigation from ALL assigned roles
    const allNavigationItems = userRoles.flatMap(
        (role) => roleNavigation[role] || []
    );

    // Remove duplicate links while preserving their original order
    const navigationItems = Array.from(
        new Map(
            allNavigationItems.map((item) => [item.path, item])
        ).values()
    );

    return (
        <div className="dashboard-layout">

            {/* TOP NAVBAR */}
            <nav className="dashboard-navbar">

                <div className="navbar-left">

                    <button
                        className="sidebar-toggle"
                        onClick={() => setSidebarOpen(!sidebarOpen)}
                        type="button"
                    >
                        ☰
                    </button>

                    <img
                        src={connectLogo}
                        alt="ECRMS Logo"
                        className="navbar-logo"
                    />

                </div>

                <div className="navbar-profile">

                    {profileImage ? (
                        <img
                            src={profileImage}
                            alt="Profile"
                            className="profile-image"
                        />
                    ) : (
                        <div className="profile-placeholder">
                            {initials || "U"}
                        </div>
                    )}

                    <span className="profile-name">
                        {userName}
                    </span>

                </div>

            </nav>

            <div className="dashboard-body">

                {/* SIDEBAR */}
                <aside
                    className={`dashboard-sidebar ${
                        sidebarOpen ? "sidebar-open" : ""
                    }`}
                >

                    <div className="sidebar-heading">
                        MAIN MENU
                    </div>

                    <ul className="sidebar-menu">

                        {navigationItems.map((item) => (
                            <li key={item.path}>

                                <NavLink
                                    to={item.path}
                                    end={item.path === "/"}
                                    className={({ isActive }) =>
                                        `sidebar-link ${
                                            isActive ? "active" : ""
                                        }`
                                    }
                                    onClick={() => setSidebarOpen(false)}
                                >
                                    {item.label}
                                </NavLink>

                            </li>
                        ))}

                    </ul>

                </aside>

                {/* MAIN CONTENT */}
                <main className="dashboard-content">
                    <Outlet />
                </main>

            </div>

            {/* FOOTER */}
            <footer className="dashboard-footer">
                © 2026 ECRMS. All rights reserved.
            </footer>

        </div>
    );
}

export default DashboardLayout;
