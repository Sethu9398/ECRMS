
import {
    describe,
    it,
    expect,
    vi,
    beforeEach,
    afterEach,
} from "vitest";

import {
    render,
    screen,
    fireEvent,
    waitFor,
    within,
} from "@testing-library/react";

import { MemoryRouter, Routes, Route } from "react-router-dom";

import DashboardLayout from "../components/DashboardLayout";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

vi.mock("../services/api", () => ({
    default: {
        put: vi.fn(),
        delete: vi.fn(),
        patch: vi.fn(),
    },
}));

const mockLogout = vi.fn();
const mockSetUser = vi.fn();

const defaultUser = {
    id: "1",
    name: "Test User",
    email: "test@example.com",
    roles: ["ADMIN"],
    profile_image: null,
};

function renderDashboard(user = defaultUser) {
    useAuth.mockReturnValue({
        user,
        setUser: mockSetUser,
        logout: mockLogout,
    });

    return render(
        <MemoryRouter initialEntries={["/"]}>
            <Routes>
                <Route element={<DashboardLayout />}>
                    <Route
                        path="/"
                        element={<h1>Dashboard Content</h1>}
                    />
                    <Route
                        path="/users"
                        element={<h1>User Management Page</h1>}
                    />
                    <Route
                        path="/roles"
                        element={<h1>Role Management Page</h1>}
                    />
                    <Route
                        path="/projects"
                        element={<h1>Projects Page</h1>}
                    />
                    <Route
                        path="/my-projects"
                        element={<h1>My Projects Page</h1>}
                    />
                    <Route
                        path="/change-requests"
                        element={<h1>Change Requests Page</h1>}
                    />
                    <Route
                        path="/attachments"
                        element={<h1>Attachments Page</h1>}
                    />
                    <Route
                        path="/developer/change-requests"
                        element={<h1>Developer Change Requests Page</h1>}
                    />
                    <Route
                        path="/release-manager/deployments"
                        element={<h1>Release Management Page</h1>}
                    />
                    <Route
                        path="/approver/pending-requests"
                        element={<h1>Pending Approvals Page</h1>}
                    />
                    <Route
                        path="/reviewer/pending-reviews"
                        element={<h1>Pending Reviews Page</h1>}
                    />
                    <Route
                        path="/reviewer/approved-requests"
                        element={<h1>Approved Requests Page</h1>}
                    />
                </Route>

                <Route
                    path="/login"
                    element={<h1>Login Page</h1>}
                />
            </Routes>
        </MemoryRouter>
    );
}

function openProfileSettings() {
    fireEvent.click(
        screen.getByRole("button", {
            name: "Open profile settings",
        })
    );

    return screen.getByRole("dialog");
}

function openProfileImageOptions() {
    openProfileSettings();

    fireEvent.click(
        screen.getByRole("button", {
            name: "Profile image options",
        })
    );
}

describe("DashboardLayout Component", () => {
    beforeEach(() => {
        vi.clearAllMocks();

        api.put.mockReset();
        api.delete.mockReset();
        api.patch.mockReset();

        mockLogout.mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // 1
    it("should render dashboard layout successfully", () => {
        renderDashboard();

        expect(
            screen.getByRole("heading", {
                name: "Dashboard Content",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText("© 2026 ECRMS. All rights reserved.")
        ).toBeInTheDocument();
    });

    // 2
    it("should display the logged-in user's name", () => {
        renderDashboard();

        expect(
            screen.getAllByText("Test User").length
        ).toBeGreaterThan(0);
    });

    // 3
    it("should display user initials when profile image is unavailable", () => {
        renderDashboard();

        expect(screen.getAllByText("TU").length).toBeGreaterThan(0);
    });

    // 4
    it("should display User when username is unavailable", () => {
        renderDashboard({
            ...defaultUser,
            name: null,
        });

        expect(screen.getAllByText("User").length).toBeGreaterThan(0);
    });

    // 5
    it("should display profile email when profile settings are opened", () => {
        renderDashboard();

        const dialog = openProfileSettings();

        expect(
            within(dialog).getByText("test@example.com")
        ).toBeInTheDocument();
    });

    // 6
    it("should display admin navigation items", () => {
        renderDashboard();

        expect(screen.getByText("User Management")).toBeInTheDocument();
        expect(screen.getByText("Role Management")).toBeInTheDocument();
        expect(screen.getByText("Projects")).toBeInTheDocument();
        expect(screen.getByText("Change Requests")).toBeInTheDocument();
        expect(screen.getByText("Attachments")).toBeInTheDocument();
    });

    // 7
    it("should display developer navigation items", () => {
        renderDashboard({
            ...defaultUser,
            roles: ["DEVELOPER"],
        });

        expect(screen.getByText("My Projects")).toBeInTheDocument();
        expect(screen.getByText("Change Requests")).toBeInTheDocument();

        expect(
            screen.queryByText("User Management")
        ).not.toBeInTheDocument();
    });

    // 8
    it("should display release manager navigation items", () => {
        renderDashboard({
            ...defaultUser,
            roles: ["RELEASE_MANAGER"],
        });

        expect(screen.getByText("Release Management")).toBeInTheDocument();
        expect(screen.getByText("Projects")).toBeInTheDocument();
    });

    // 9
    it("should display approver navigation items", () => {
        renderDashboard({
            ...defaultUser,
            roles: ["APPROVER"],
        });

        expect(screen.getByText("Pending Approvals")).toBeInTheDocument();
        expect(screen.getByText("Projects")).toBeInTheDocument();
    });

    // 10
    it("should display reviewer navigation items", () => {
        renderDashboard({
            ...defaultUser,
            roles: ["REVIEWER"],
        });

        expect(screen.getByText("Pending Reviews")).toBeInTheDocument();
        expect(screen.getByText("Approved Request")).toBeInTheDocument();
    });

    // 11
    it("should normalize lowercase role names", () => {
        renderDashboard({
            ...defaultUser,
            roles: ["admin"],
        });

        expect(screen.getByText("User Management")).toBeInTheDocument();
    });

    // 12
    it("should support role objects containing role names", () => {
        renderDashboard({
            ...defaultUser,
            roles: [{ name: "ADMIN" }],
        });

        expect(screen.getByText("User Management")).toBeInTheDocument();
    });

    // 13
    it("should support role objects containing role_name", () => {
        renderDashboard({
            ...defaultUser,
            roles: [{ role_name: "DEVELOPER" }],
        });

        expect(screen.getByText("My Projects")).toBeInTheDocument();
    });

    // 14
    it("should support role objects containing role", () => {
        renderDashboard({
            ...defaultUser,
            roles: [{ role: "APPROVER" }],
        });

        expect(screen.getByText("Pending Approvals")).toBeInTheDocument();
    });

    // 15
    it("should support role objects containing code", () => {
        renderDashboard({
            ...defaultUser,
            roles: [{ code: "REVIEWER" }],
        });

        expect(screen.getByText("Pending Reviews")).toBeInTheDocument();
    });

    // 16
    it("should display unique navigation items for multiple roles", () => {
        renderDashboard({
            ...defaultUser,
            roles: ["ADMIN", "DEVELOPER"],
        });

        expect(screen.getByText("User Management")).toBeInTheDocument();
        expect(screen.getByText("My Projects")).toBeInTheDocument();

        expect(screen.getAllByText("Dashboard")).toHaveLength(1);
    });

    // 17
    it("should render dashboard without navigation errors when roles are missing", () => {
        renderDashboard({
            ...defaultUser,
            roles: undefined,
        });

        expect(
            screen.getByRole("heading", {
                name: "Dashboard Content",
            })
        ).toBeInTheDocument();
    });

    // 18
    it("should open sidebar when sidebar toggle is clicked", () => {
        renderDashboard();

        const sidebar = document.querySelector(".dashboard-sidebar");

        fireEvent.click(
            screen.getByRole("button", {
                name: "Toggle sidebar",
            })
        );

        expect(sidebar).toHaveClass("sidebar-open");
    });

    // 19
    it("should close sidebar when toggle is clicked again", () => {
        renderDashboard();

        const sidebar = document.querySelector(".dashboard-sidebar");

        const toggle = screen.getByRole("button", {
            name: "Toggle sidebar",
        });

        fireEvent.click(toggle);
        expect(sidebar).toHaveClass("sidebar-open");

        fireEvent.click(toggle);
        expect(sidebar).not.toHaveClass("sidebar-open");
    });

    // 20
    it("should open profile settings modal", () => {
        renderDashboard();

        const dialog = openProfileSettings();

        expect(dialog).toBeInTheDocument();

        expect(
            within(dialog).getByRole("heading", {
                name: "Profile Settings",
            })
        ).toBeInTheDocument();
    });

    // 21 - FIXED: Select footer Close button specifically
    it("should close profile settings modal", () => {
        renderDashboard();

        const dialog = openProfileSettings();

        const footerCloseButton = dialog.querySelector(
            ".profile-modal-footer button"
        );

        expect(footerCloseButton).not.toBeNull();

        fireEvent.click(footerCloseButton);

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    // 22
    it("should display profile image options", () => {
        renderDashboard();

        openProfileSettings();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Profile image options",
            })
        );

        expect(
            screen.getByRole("button", {
                name: "Upload Photo",
            })
        ).toBeInTheDocument();
    });

    // 23
    it("should trigger the file input when Upload Photo is clicked", () => {
        renderDashboard();

        openProfileImageOptions();

        const fileInput = document.querySelector('input[type="file"]');
        const clickSpy = vi.spyOn(fileInput, "click");

        fireEvent.click(
            screen.getByRole("button", {
                name: "Upload Photo",
            })
        );

        expect(clickSpy).toHaveBeenCalled();
    });

    // 24
    it("should reject files that are not images", async () => {
        renderDashboard();

        openProfileSettings();

        const fileInput = document.querySelector('input[type="file"]');

        const invalidFile = new File(
            ["test content"],
            "document.txt",
            { type: "text/plain" }
        );

        fireEvent.change(fileInput, {
            target: {
                files: [invalidFile],
            },
        });

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent("Please select a valid image file.");

        expect(api.put).not.toHaveBeenCalled();
    });

    // 25
    it("should upload a valid profile image successfully", async () => {
        api.put.mockResolvedValue({
            data: {
                profile_image: "/uploads/profile.png",
            },
        });

        renderDashboard();

        openProfileSettings();

        const fileInput = document.querySelector('input[type="file"]');

        const imageFile = new File(
            ["image content"],
            "profile.png",
            { type: "image/png" }
        );

        fireEvent.change(fileInput, {
            target: {
                files: [imageFile],
            },
        });

        await waitFor(() => {
            expect(api.put).toHaveBeenCalledWith(
                "/auth/profile-image",
                expect.any(FormData),
                {
                    headers: {
                        "Content-Type": "multipart/form-data",
                    },
                }
            );
        });

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent("Profile image updated successfully.");

        expect(mockSetUser).toHaveBeenCalledWith(expect.any(Function));
    });

    // 26
    it("should display an error when upload response has no profile image URL", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});

        api.put.mockResolvedValue({
            data: {},
        });

        renderDashboard();

        openProfileSettings();

        const fileInput = document.querySelector('input[type="file"]');

        const imageFile = new File(
            ["image content"],
            "profile.png",
            { type: "image/png" }
        );

        fireEvent.change(fileInput, {
            target: {
                files: [imageFile],
            },
        });

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent(
            "Upload response did not contain the profile image URL."
        );
    });

    // 27
    it("should display API error when profile image upload fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});

        api.put.mockRejectedValue({
            response: {
                data: {
                    detail: "Upload failed",
                },
            },
        });

        renderDashboard();

        openProfileSettings();

        const fileInput = document.querySelector('input[type="file"]');

        const imageFile = new File(
            ["image content"],
            "profile.png",
            { type: "image/png" }
        );

        fireEvent.change(fileInput, {
            target: {
                files: [imageFile],
            },
        });

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent("Upload failed");
    });

    // 28
    it("should display existing profile image", () => {
        renderDashboard({
            ...defaultUser,
            profile_image: "/uploads/existing.png",
        });

        expect(
            screen.getAllByRole("img", {
                name: "Profile",
            }).length
        ).toBeGreaterThan(0);
    });

    // 29
    it("should display Change Photo when profile image exists", () => {
        renderDashboard({
            ...defaultUser,
            profile_image: "/uploads/existing.png",
        });

        openProfileImageOptions();

        expect(
            screen.getByRole("button", {
                name: "Change Photo",
            })
        ).toBeInTheDocument();
    });

    // 30
    it("should open full profile image viewer", () => {
        renderDashboard({
            ...defaultUser,
            profile_image: "/uploads/existing.png",
        });

        openProfileImageOptions();

        fireEvent.click(
            screen.getByRole("button", {
                name: "View Photo",
            })
        );

        expect(
            screen.getByRole("img", {
                name: "Full profile",
            })
        ).toBeInTheDocument();
    });

    // 31
    it("should close full profile image viewer", () => {
        renderDashboard({
            ...defaultUser,
            profile_image: "/uploads/existing.png",
        });

        openProfileImageOptions();

        fireEvent.click(
            screen.getByRole("button", {
                name: "View Photo",
            })
        );

        fireEvent.click(
            screen.getByRole("button", {
                name: "Close image viewer",
            })
        );

        expect(
            screen.queryByRole("img", {
                name: "Full profile",
            })
        ).not.toBeInTheDocument();
    });

    // 32
    it("should not remove profile image when confirmation is cancelled", () => {
        vi.spyOn(window, "confirm").mockReturnValue(false);

        renderDashboard({
            ...defaultUser,
            profile_image: "/uploads/existing.png",
        });

        openProfileImageOptions();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Remove Photo",
            })
        );

        expect(window.confirm).toHaveBeenCalledWith(
            "Are you sure you want to remove your profile image?"
        );

        expect(api.delete).not.toHaveBeenCalled();
    });

    // 33
    it("should remove profile image after confirmation", async () => {
        vi.spyOn(window, "confirm").mockReturnValue(true);

        api.delete.mockResolvedValue({
            data: {},
        });

        renderDashboard({
            ...defaultUser,
            profile_image: "/uploads/existing.png",
        });

        openProfileImageOptions();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Remove Photo",
            })
        );

        await waitFor(() => {
            expect(api.delete).toHaveBeenCalledWith(
                "/auth/profile-image"
            );
        });

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent("Profile image removed successfully.");

        expect(mockSetUser).toHaveBeenCalledWith(expect.any(Function));
    });

    // 34
    it("should display error when profile image removal fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(window, "confirm").mockReturnValue(true);

        api.delete.mockRejectedValue({
            response: {
                data: {
                    detail: "Unable to remove image",
                },
            },
        });

        renderDashboard({
            ...defaultUser,
            profile_image: "/uploads/existing.png",
        });

        openProfileImageOptions();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Remove Photo",
            })
        );

        expect(
            await screen.findByRole("alert")
        ).toHaveTextContent("Unable to remove image");
    });

    // 35
    it("should open username editing mode", () => {
        renderDashboard();

        const dialog = openProfileSettings();

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Edit username",
            })
        );

        expect(
            within(dialog).getByRole("button", {
                name: "Save username",
            })
        ).toBeInTheDocument();

        expect(
            within(dialog).getByRole("button", {
                name: "Cancel editing",
            })
        ).toBeInTheDocument();
    });

    // 36
    it("should reject username shorter than two characters", async () => {
        renderDashboard();

        const dialog = openProfileSettings();

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Edit username",
            })
        );

        const nameInput = within(dialog).getByRole("textbox");

        fireEvent.change(nameInput, {
            target: {
                value: "A",
            },
        });

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Save username",
            })
        );

        expect(
            await within(dialog).findByRole("alert")
        ).toHaveTextContent("Name must contain at least 2 characters.");

        expect(api.patch).not.toHaveBeenCalled();
    });

    // 37
    it("should update username successfully", async () => {
        api.patch.mockResolvedValue({
            data: {
                name: "Updated User",
            },
        });

        renderDashboard();

        const dialog = openProfileSettings();

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Edit username",
            })
        );

        fireEvent.change(
            within(dialog).getByRole("textbox"),
            {
                target: {
                    value: "Updated User",
                },
            }
        );

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Save username",
            })
        );

        await waitFor(() => {
            expect(api.patch).toHaveBeenCalledWith(
                "/auth/profile",
                {
                    name: "Updated User",
                }
            );
        });

        expect(
            await within(dialog).findByRole("alert")
        ).toHaveTextContent("Username updated successfully.");

        expect(mockSetUser).toHaveBeenCalledWith(expect.any(Function));
    });

    // 38
    it("should display error when username update fails", async () => {
        api.patch.mockRejectedValue({
            response: {
                data: {
                    detail: "Username update failed",
                },
            },
        });

        renderDashboard();

        const dialog = openProfileSettings();

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Edit username",
            })
        );

        fireEvent.change(
            within(dialog).getByRole("textbox"),
            {
                target: {
                    value: "New Username",
                },
            }
        );

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Save username",
            })
        );

        expect(
            await within(dialog).findByRole("alert")
        ).toHaveTextContent("Username update failed");
    });

    // 39 - FIXED: Check username only inside the profile dialog
    it("should cancel username editing", () => {
        renderDashboard();

        const dialog = openProfileSettings();

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Edit username",
            })
        );

        fireEvent.change(
            within(dialog).getByRole("textbox"),
            {
                target: {
                    value: "Temporary Name",
                },
            }
        );

        fireEvent.click(
            within(dialog).getByRole("button", {
                name: "Cancel editing",
            })
        );

        expect(
            within(dialog).queryByRole("textbox")
        ).not.toBeInTheDocument();

        expect(
            within(dialog).getByText("Test User", {
                selector: ".form-control",
            })
        ).toBeInTheDocument();
    });

    // 40
    it("should call logout and navigate to login page", async () => {
        renderDashboard();

        fireEvent.click(
            screen.getByRole("button", {
                name: /Logout/i,
            })
        );

        await waitFor(() => {
            expect(mockLogout).toHaveBeenCalledTimes(1);
        });

        expect(
            await screen.findByRole("heading", {
                name: "Login Page",
            })
        ).toBeInTheDocument();
    });
});
