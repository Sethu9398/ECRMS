
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import connectLogo from "../assets/logo.png";
import "../styles/DashboardLayout.css";

function DashboardLayout() {
    const [sidebarOpen, setSidebarOpen] = useState(false);

    // Get logged-in user information
    const user = JSON.parse(localStorage.getItem("ecrms_user") || "null");

    const userName = user?.name || "User";
    const profileImage = user?.profile_image_url;

    const initials = userName
        .split(" ")
        .filter(Boolean)
        .map((word) => word[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

    // Common navigation for ECRMS users
    const navigationItems = [
        { label: "Dashboard", path: "/" },
        { label: "Projects", path: "/projects" },
        { label: "Change Requests", path: "/change-requests" },
        { label: "Attachments", path: "/attachments" },
    ];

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
