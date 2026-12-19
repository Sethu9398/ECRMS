
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import connectLogo from "../assets/logo.png";
import "../styles/DashboardLayout.css";

function DashboardLayout() {
    const [sidebarOpen, setSidebarOpen] = useState(false);

    // Logged-in user information
    const { user } = useAuth();

    const userName = user?.name || "User";
    const profileImage = user?.profile_image;

    // Normalize all assigned roles
    const userRoles = (user?.roles || []).map((role) =>
        role.trim().toUpperCase().replace(/[\s-]+/g, "_")
    );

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
            { label: "Change Requests", path: "/change-requests" },
            { label: "Attachments", path: "/attachments" },
        ],

        RELEASE_MANAGER: [
            { label: "Dashboard", path: "/" },
            { label: "Projects", path: "/my-projects" },
            { label: "Release Management", path: "/releases" },
            { label: "Change Requests", path: "/change-requests" },
            { label: "Attachments", path: "/attachments" },
        ],

        APPROVER: [
            { label: "Dashboard", path: "/" },
            { label: "Projects", path: "/my-projects" },
            { label: "Pending Approvals", path: "/approvals" },
            { label: "Change Requests", path: "/change-requests" },
            { label: "Attachments", path: "/attachments" },
        ],

        REVIEWER: [
            { label: "Dashboard", path: "/" },
            { label: "Projects", path: "/my-projects" },
            { label: "Pending Reviews", path: "/reviews" },
            { label: "Change Requests", path: "/change-requests" },
            { label: "Attachments", path: "/attachments" },
        ],
    };

    // Combine navigation from every assigned role
    const allNavigationItems = userRoles.flatMap(
        (role) => roleNavigation[role] || []
    );

    // Remove duplicate navigation links using their paths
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
