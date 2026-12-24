
import { useRef, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import connectLogo from "../assets/logo.png";
import "../styles/DashboardLayout.css";

function DashboardLayout() {
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [profileOpen, setProfileOpen] = useState(false);
    const [profileActionsOpen, setProfileActionsOpen] = useState(false);
    const [viewImageOpen, setViewImageOpen] = useState(false);
    const [editingName, setEditingName] = useState(false);
    const [nameInput, setNameInput] = useState("");
    const [busy, setBusy] = useState("");
    const [message, setMessage] = useState({ type: "", text: "" });

    // Reference to hidden system file input
    const imageInputRef = useRef(null);

    const { user, setUser, logout } = useAuth();
    const navigate = useNavigate();

    const userName = user?.name || "User";
    const profileImage = user?.profile_image;

    const userRoles = (Array.isArray(user?.roles) ? user.roles : [])
        .map((role) => {
            const value =
                typeof role === "string"
                    ? role
                    : role?.name ||
                    role?.role_name ||
                    role?.role ||
                    role?.code;

            return typeof value === "string"
                ? value.trim().toUpperCase().replace(/[\s-]+/g, "_")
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
            // { label: "Change Requests", path: "/change-requests" },
            // { label: "Attachments", path: "/attachments" },
        ],

        APPROVER: [
            { label: "Dashboard", path: "/" },
            { label: "Projects", path: "/my-projects" },
            { label: "Pending Approvals",path: "/approver/pending-requests"},
        ],

        REVIEWER: [
            { label: "Dashboard", path: "/" },
            { label: "Projects", path: "/my-projects" },
            { label: "Pending Reviews",path: "/reviewer/pending-reviews"},
            { label: "Approved Request",path: "/reviewer/approved-requests"},
        ],
    };

    const allItems = userRoles.flatMap(
        (role) => roleNavigation[role] || []
    );

    const navigationItems = Array.from(
        new Map(allItems.map((item) => [item.path, item])).values()
    );

    // Open profile modal
    const openProfile = () => {
        setNameInput(userName);
        setEditingName(false);
        setProfileActionsOpen(false);
        setViewImageOpen(false);
        setMessage({ type: "", text: "" });
        setProfileOpen(true);
        setSidebarOpen(false);
    };

    // Close profile modal
    const closeProfile = () => {
        if (busy) return;

        setProfileOpen(false);
        setProfileActionsOpen(false);
        setViewImageOpen(false);
        setEditingName(false);
        setMessage({ type: "", text: "" });
    };

    // Open system file picker
    const openImagePicker = () => {
        if (busy) return;

        setMessage({ type: "", text: "" });
        setProfileActionsOpen(false);

        // Open the actual system file selection window
        imageInputRef.current?.click();
    };

    // Upload or change profile image
    const uploadImage = async (event) => {
        const file = event.target.files?.[0];

        if (!file) return;

        // Validate image type
        if (!file.type.startsWith("image/")) {
            setMessage({
                type: "error",
                text: "Please select a valid image file.",
            });

            event.target.value = "";
            return;
        }

        try {
            setBusy("upload");
            setMessage({ type: "", text: "" });

            const formData = new FormData();

            // Backend expects the multipart field name: file
            formData.append("file", file, file.name);

            // IMPORTANT:
            // Shared Axios instance defaults to application/json.
            // Override it for this FormData request.
            const response = await api.put(
                "/auth/profile-image",
                formData,
                {
                    headers: {
                        "Content-Type": "multipart/form-data",
                    },
                }
            );

            const uploadedImage = response.data?.profile_image;

            if (!uploadedImage) {
                throw new Error(
                    "Upload response did not contain the profile image URL."
                );
            }

            // Update profile image immediately in the UI
            setUser((previous) => ({
                ...previous,
                profile_image: uploadedImage,
            }));

            setProfileActionsOpen(false);

            setMessage({
                type: "success",
                text: "Profile image updated successfully.",
            });
        } catch (error) {
            console.error("Profile image upload error:", error);

            const detail = error.response?.data?.detail;

            setMessage({
                type: "error",
                text:
                    typeof detail === "string"
                        ? detail
                        : error.message ||
                        "Unable to upload profile image. Please try again.",
            });
        } finally {
            setBusy("");
            // Reset input so the same image can be selected again
            event.target.value = "";
        }
    };

    // Remove profile image
    const removeImage = async () => {
        if (!profileImage || busy) return;

        const confirmed = window.confirm(
            "Are you sure you want to remove your profile image?"
        );

        if (!confirmed) return;

        try {
            setBusy("remove");
            setMessage({ type: "", text: "" });

            await api.delete("/auth/profile-image");

            setUser((previous) => ({
                ...previous,
                profile_image: null,
            }));

            setProfileActionsOpen(false);
            setViewImageOpen(false);

            setMessage({
                type: "success",
                text: "Profile image removed successfully.",
            });
        } catch (error) {
            console.error("Profile image removal error:", error);

            const detail = error.response?.data?.detail;

            setMessage({
                type: "error",
                text:
                    typeof detail === "string"
                        ? detail
                        : "Unable to remove profile image.",
            });
        } finally {
            setBusy("");
        }
    };

    // Update username
    const updateName = async (event) => {
        event.preventDefault();

        const name = nameInput.trim();

        if (name.length < 2) {
            setMessage({
                type: "error",
                text: "Name must contain at least 2 characters.",
            });
            return;
        }

        if (name === userName) {
            setEditingName(false);
            return;
        }

        try {
            setBusy("name");
            setMessage({ type: "", text: "" });

            const response = await api.patch("/auth/profile", { name });

            setUser((previous) => ({
                ...previous,
                name: response.data?.name || name,
            }));

            setEditingName(false);

            setMessage({
                type: "success",
                text: "Username updated successfully.",
            });
        } catch (error) {
            const detail = error.response?.data?.detail;

            setMessage({
                type: "error",
                text:
                    typeof detail === "string"
                        ? detail
                        : "Unable to update username.",
            });
        } finally {
            setBusy("");
        }
    };

    // Logout
    const handleLogout = async () => {
        setSidebarOpen(false);
        await logout();
        navigate("/login", { replace: true });
    };

    return (
        <div className="dashboard-layout">

            {/* Navbar */}
            <nav className="dashboard-navbar">

                <div className="navbar-left">

                    <button
                        type="button"
                        className="sidebar-toggle"
                        onClick={() => setSidebarOpen(!sidebarOpen)}
                        aria-label="Toggle sidebar"
                    >
                        <i className="bi bi-list"></i>
                    </button>

                    <img
                        src={connectLogo}
                        alt="ECRMS Logo"
                        className="navbar-logo"
                    />

                </div>

                <button
                    type="button"
                    className="navbar-profile navbar-profile-button"
                    onClick={openProfile}
                    aria-label="Open profile settings"
                >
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

                    <span className="profile-name">{userName}</span>
                </button>

            </nav>

            {/* Dashboard Body */}
            <div className="dashboard-body">

                {/* Sidebar */}
                <aside
                    className={`dashboard-sidebar ${sidebarOpen ? "sidebar-open" : ""
                        }`}
                >

                    {/* Scrollable Navigation */}
                    <div className="sidebar-main">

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
                                            `sidebar-link ${isActive ? "active" : ""
                                            }`
                                        }
                                        onClick={() => setSidebarOpen(false)}
                                    >
                                        {item.label}
                                    </NavLink>
                                </li>
                            ))}
                        </ul>

                    </div>

                    {/* Fixed Sidebar Bottom */}
                    <div className="sidebar-bottom">

                        <button
                            type="button"
                            className="sidebar-action sidebar-profile-action"
                            onClick={openProfile}
                        >
                            {profileImage ? (
                                <img
                                    src={profileImage}
                                    alt="Profile"
                                    className="sidebar-user-image"
                                />
                            ) : (
                                <span className="sidebar-user-initials">
                                    {initials || "U"}
                                </span>
                            )}

                            <span className="sidebar-user-details">
                                <strong>{userName}</strong>
                                <small>Profile settings</small>
                            </span>
                        </button>

                        <button
                            type="button"
                            className="btn btn-danger w-100 d-flex align-items-center justify-content-center gap-2 sidebar-logout-button"
                            onClick={handleLogout}
                        >
                            <i className="bi bi-box-arrow-right"></i>
                            Logout
                        </button>

                    </div>

                </aside>

                {/* Main Content */}
                <main className="dashboard-content">
                    <Outlet />
                </main>

            </div>

            {/* Footer */}
            <footer className="dashboard-footer">
                © 2026 ECRMS. All rights reserved.
            </footer>

            {/* Profile Modal */}
            {profileOpen && (
                <div
                    className="profile-modal-backdrop"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            closeProfile();
                        }
                    }}
                >

                    <div
                        className="profile-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="profile-modal-title"
                    >

                        {/* Modal Header */}
                        <div className="profile-modal-header">

                            <div>
                                <h2 id="profile-modal-title">
                                    Profile Settings
                                </h2>

                                <p>
                                    Manage your account information.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="btn-close"
                                onClick={closeProfile}
                                disabled={!!busy}
                                aria-label="Close"
                            />

                        </div>

                        {/* Modal Body */}
                        <div className="profile-modal-body">

                            {message.text && (
                                <div
                                    className={`alert ${message.type === "error"
                                            ? "alert-danger"
                                            : "alert-success"
                                        } py-2 small`}
                                    role="alert"
                                >
                                    {message.text}
                                </div>
                            )}

                            {/* Center Profile Image */}
                            <section className="profile-center-section">

                                <div className="profile-modal-avatar-wrap">

                                    {profileImage ? (
                                        <img
                                            src={profileImage}
                                            alt="Profile"
                                            className="profile-modal-avatar"
                                        />
                                    ) : (
                                        <div className="profile-modal-avatar profile-modal-avatar-placeholder">
                                            {initials || "U"}
                                        </div>
                                    )}

                                    {/* Plus Button */}
                                    <button
                                        type="button"
                                        className="profile-avatar-add-button"
                                        onClick={() =>
                                            setProfileActionsOpen(
                                                !profileActionsOpen
                                            )
                                        }
                                        disabled={!!busy}
                                        aria-label="Profile image options"
                                    >
                                        <i className="bi bi-plus-lg"></i>
                                    </button>

                                </div>

                                <h5 className="mt-3 mb-1">
                                    {userName}
                                </h5>

                                <small className="text-muted">
                                    Profile photo
                                </small>

                                {/* Image Options */}
                                {profileActionsOpen && (
                                    <div className="profile-image-actions">

                                        <button
                                            type="button"
                                            className="dropdown-item"
                                            onClick={openImagePicker}
                                            disabled={!!busy}
                                        >
                                            <i className="bi bi-camera me-2"></i>
                                            {profileImage
                                                ? "Change Photo"
                                                : "Upload Photo"}
                                        </button>

                                        {profileImage && (
                                            <>
                                                <button
                                                    type="button"
                                                    className="dropdown-item"
                                                    onClick={() => {
                                                        setViewImageOpen(true);
                                                        setProfileActionsOpen(false);
                                                    }}
                                                >
                                                    <i className="bi bi-eye me-2"></i>
                                                    View Photo
                                                </button>

                                                <button
                                                    type="button"
                                                    className="dropdown-item text-danger"
                                                    onClick={removeImage}
                                                    disabled={!!busy}
                                                >
                                                    <i className="bi bi-trash me-2"></i>
                                                    {busy === "remove"
                                                        ? "Removing..."
                                                        : "Remove Photo"}
                                                </button>
                                            </>
                                        )}

                                    </div>
                                )}

                                {/* Always-mounted hidden file input */}
                                <input
                                    ref={imageInputRef}
                                    type="file"
                                    accept="image/*"
                                    className="d-none"
                                    onChange={uploadImage}
                                />

                                {busy === "upload" && (
                                    <small className="text-primary mt-2">
                                        <span className="spinner-border spinner-border-sm me-2"></span>
                                        Uploading image...
                                    </small>
                                )}

                            </section>

                            <hr className="my-4" />

                            {/* Username Section */}
                            <section>

                                <div className="profile-name-heading">

                                    <label className="form-label fw-semibold mb-0">
                                        Username
                                    </label>

                                    {!editingName && (
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-light"
                                            onClick={() => {
                                                setNameInput(userName);
                                                setEditingName(true);
                                                setMessage({
                                                    type: "",
                                                    text: "",
                                                });
                                            }}
                                            aria-label="Edit username"
                                        >
                                            <i className="bi bi-pencil-square"></i>
                                        </button>
                                    )}

                                </div>

                                {editingName ? (
                                    <form
                                        onSubmit={updateName}
                                        className="mt-2"
                                    >
                                        <div className="input-group">

                                            <input
                                                type="text"
                                                className="form-control"
                                                value={nameInput}
                                                onChange={(event) =>
                                                    setNameInput(
                                                        event.target.value
                                                    )
                                                }
                                                minLength={2}
                                                maxLength={150}
                                                required
                                                autoFocus
                                            />

                                            <button
                                                type="submit"
                                                className="btn btn-primary"
                                                disabled={!!busy}
                                                aria-label="Save username"
                                            >
                                                {busy === "name" ? (
                                                    <span className="spinner-border spinner-border-sm"></span>
                                                ) : (
                                                    <i className="bi bi-check-lg"></i>
                                                )}
                                            </button>

                                            <button
                                                type="button"
                                                className="btn btn-outline-secondary"
                                                onClick={() => {
                                                    setEditingName(false);
                                                    setNameInput(userName);
                                                }}
                                                disabled={!!busy}
                                                aria-label="Cancel editing"
                                            >
                                                <i className="bi bi-x-lg"></i>
                                            </button>

                                        </div>
                                    </form>
                                ) : (
                                    <div className="form-control bg-light mt-2">
                                        {userName}
                                    </div>
                                )}

                            </section>

                            {/* Email */}
                            <section className="mt-3">

                                <label className="form-label fw-semibold">
                                    Email Address
                                </label>

                                <div className="form-control bg-light">
                                    {user?.email || "Email unavailable"}
                                </div>

                            </section>

                        </div>

                        {/* Modal Footer */}
                        <div className="profile-modal-footer">

                            <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={closeProfile}
                                disabled={!!busy}
                            >
                                Close
                            </button>

                        </div>

                    </div>

                </div>
            )}

            {/* Full Image Viewer */}
            {viewImageOpen && profileImage && (
                <div
                    className="profile-image-viewer"
                    onClick={() => setViewImageOpen(false)}
                >

                    <button
                        type="button"
                        className="btn btn-light profile-image-viewer-close"
                        onClick={() => setViewImageOpen(false)}
                        aria-label="Close image viewer"
                    >
                        <i className="bi bi-x-lg"></i>
                    </button>

                    <img
                        src={profileImage}
                        alt="Full profile"
                        onClick={(event) => event.stopPropagation()}
                    />

                </div>
            )}

        </div>
    );
}

export default DashboardLayout;
