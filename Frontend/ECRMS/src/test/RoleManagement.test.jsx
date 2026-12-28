
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
    render,
    screen,
    fireEvent,
    within,
} from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

import RoleBasedDashboard from "../components/RoleBasedDashboard";
import { useAuth } from "../context/AuthContext";
import { useRole } from "../context/RoleContext";
import api from "../services/api";

vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

vi.mock("../context/RoleContext", () => ({
    useRole: vi.fn(),
}));

vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
    },
}));

describe("RoleBasedDashboard with CommonDashboard", () => {
    let mockSetActiveRole;

    const testProjects = [
        {
            id: 101,
            name: "ECRMS Test Project",
            is_active: true,
            developer_ids: ["dev-1", "dev-2"],
        },
        {
            id: 102,
            name: "Inactive Test Project",
            is_active: false,
            developer_ids: [],
        },
    ];

    const makeUser = (roles = ["ADMIN"]) => ({
        id: 1,
        name: "Test User",
        email: "test@example.com",
        roles,
    });

    beforeEach(() => {
        vi.clearAllMocks();

        mockSetActiveRole = vi.fn();

        useAuth.mockReturnValue({
            user: makeUser(),
        });

        useRole.mockReturnValue({
            activeRole: null,
            setActiveRole: mockSetActiveRole,
        });

        api.get.mockImplementation((url) => {
            switch (url) {
                case "/projects/all":
                case "/projects/my-projects":
                    return Promise.resolve({
                        data: testProjects,
                    });

                case "/auth/admin/users":
                    return Promise.resolve({
                        data: [{ id: 1 }, { id: 2 }],
                    });

                case "/change-requests/review/pending":
                    return Promise.resolve({
                        data: {
                            change_requests: [
                                { id: 11 },
                                { id: 12 },
                            ],
                        },
                    });

                case "/change-requests/approval/pending":
                    return Promise.resolve({
                        data: {
                            change_requests: [
                                { id: 21 },
                            ],
                        },
                    });

                case "/change-requests/deployment/pending":
                    return Promise.resolve({
                        data: {
                            change_requests: [
                                { id: 31 },
                                { id: 32 },
                            ],
                        },
                    });

                default:
                    return Promise.reject(
                        new Error(`Unexpected API URL: ${url}`)
                    );
            }
        });
    });

    const renderPage = () =>
        render(
            <MemoryRouter initialEntries={["/dashboard"]}>
                <Routes>
                    <Route
                        path="/dashboard"
                        element={<RoleBasedDashboard />}
                    />

                    <Route
                        path="/unauthorized"
                        element={<div>Unauthorized Page</div>}
                    />
                </Routes>
            </MemoryRouter>
        );

    // --------------------------------------------------
    // 1. Dashboard rendering for all supported roles
    // --------------------------------------------------

    it.each([
        ["ADMIN", "Administrator", "/projects/all"],
        ["DEVELOPER", "Developer", "/projects/my-projects"],
        ["REVIEWER", "Reviewer", "/projects/my-projects"],
        ["APPROVER", "Approver", "/projects/my-projects"],
        [
            "RELEASE_MANAGER",
            "Release Manager",
            "/projects/my-projects",
        ],
    ])(
        "renders CommonDashboard for %s role",
        async (role, label, endpoint) => {
            useAuth.mockReturnValue({
                user: makeUser([role]),
            });

            renderPage();

            expect(
                screen.getByRole("heading", {
                    name: "Welcome back, Test User!",
                })
            ).toBeInTheDocument();

            expect(screen.getByText(label)).toBeInTheDocument();

            expect(
                await screen.findByText("ECRMS Test Project")
            ).toBeInTheDocument();

            expect(api.get).toHaveBeenCalledWith(endpoint);
        }
    );

    // --------------------------------------------------
    // 2. Unauthorized access
    // --------------------------------------------------

    it("redirects to unauthorized when roles are empty", () => {
        useAuth.mockReturnValue({
            user: makeUser([]),
        });

        renderPage();

        expect(
            screen.getByText("Unauthorized Page")
        ).toBeInTheDocument();

        expect(api.get).not.toHaveBeenCalled();
    });

    it("redirects to unauthorized when user is null", () => {
        useAuth.mockReturnValue({
            user: null,
        });

        renderPage();

        expect(
            screen.getByText("Unauthorized Page")
        ).toBeInTheDocument();

        expect(api.get).not.toHaveBeenCalled();
    });

    it("redirects when all roles are unsupported", () => {
        useAuth.mockReturnValue({
            user: makeUser(["UNKNOWN", "GUEST"]),
        });

        renderPage();

        expect(
            screen.getByText("Unauthorized Page")
        ).toBeInTheDocument();
    });

    // --------------------------------------------------
    // 3. Role normalization
    // --------------------------------------------------

    it("normalizes lowercase role names and renders the dashboard", async () => {
        useAuth.mockReturnValue({
            user: makeUser(["admin"]),
        });

        renderPage();

        // RoleBasedDashboard should accept lowercase admin.
        // Do not assume CommonDashboard displays "Administrator".
        expect(
            screen.getByRole("heading", {
                name: "Welcome back, Test User!",
            })
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Unauthorized Page")
        ).not.toBeInTheDocument();

        expect(
            await screen.findByText("ECRMS Test Project")
        ).toBeInTheDocument();
    });

    it("normalizes spaces and hyphens in role names", async () => {
        useAuth.mockReturnValue({
            user: makeUser(["release-manager"]),
        });

        renderPage();

        expect(
            screen.getByRole("heading", {
                name: "Welcome back, Test User!",
            })
        ).toBeInTheDocument();

        expect(
            await screen.findByText("ECRMS Test Project")
        ).toBeInTheDocument();
    });

    it("ignores unsupported roles when a supported role is present", async () => {
        useAuth.mockReturnValue({
            user: makeUser(["UNKNOWN", "ADMIN"]),
        });

        renderPage();

        expect(
            screen.getByRole("heading", {
                name: "Welcome back, Test User!",
            })
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Unauthorized Page")
        ).not.toBeInTheDocument();

        expect(
            await screen.findByText("ECRMS Test Project")
        ).toBeInTheDocument();
    });

    // --------------------------------------------------
    // 4. Multiple role selection
    // --------------------------------------------------

    it("shows role selection for a user with multiple supported roles", () => {
        useAuth.mockReturnValue({
            user: makeUser(["ADMIN", "DEVELOPER"]),
        });

        renderPage();

        expect(
            screen.getByText("Choose Your Dashboard")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Select a role to continue.")
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", {
                name: /ADMIN Open Dashboard/i,
            })
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", {
                name: /DEVELOPER Open Dashboard/i,
            })
        ).toBeInTheDocument();

        expect(api.get).not.toHaveBeenCalled();
    });

    it("calls setActiveRole when a role option is selected", () => {
        useAuth.mockReturnValue({
            user: makeUser(["ADMIN", "DEVELOPER"]),
        });

        renderPage();

        fireEvent.click(
            screen.getByRole("button", {
                name: /ADMIN Open Dashboard/i,
            })
        );

        expect(mockSetActiveRole).toHaveBeenCalledWith("ADMIN");
    });

    it("renders CommonDashboard for a valid selected activeRole", async () => {
        useAuth.mockReturnValue({
            user: makeUser(["ADMIN", "DEVELOPER"]),
        });

        useRole.mockReturnValue({
            activeRole: "ADMIN",
            setActiveRole: mockSetActiveRole,
        });

        renderPage();

        expect(
            screen.getByRole("button", {
                name: "Switch Role",
            })
        ).toBeInTheDocument();

        expect(
            await screen.findByText("ECRMS Test Project")
        ).toBeInTheDocument();
    });

    it("calls setActiveRole with null when Switch Role is clicked", () => {
        useAuth.mockReturnValue({
            user: makeUser(["ADMIN", "DEVELOPER"]),
        });

        useRole.mockReturnValue({
            activeRole: "ADMIN",
            setActiveRole: mockSetActiveRole,
        });

        renderPage();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Switch Role",
            })
        );

        expect(mockSetActiveRole).toHaveBeenCalledWith(null);
    });

    it("shows role selection when activeRole is not one of the user's roles", () => {
        useAuth.mockReturnValue({
            user: makeUser(["ADMIN", "DEVELOPER"]),
        });

        useRole.mockReturnValue({
            activeRole: "REVIEWER",
            setActiveRole: mockSetActiveRole,
        });

        renderPage();

        expect(
            screen.getByText("Choose Your Dashboard")
        ).toBeInTheDocument();

        expect(api.get).not.toHaveBeenCalled();
    });

    it("removes duplicate roles from role selection", () => {
        useAuth.mockReturnValue({
            user: makeUser([
                "ADMIN",
                "ADMIN",
                "DEVELOPER",
            ]),
        });

        renderPage();

        expect(
            screen.getAllByRole("button", {
                name: /ADMIN Open Dashboard/i,
            })
        ).toHaveLength(1);
    });

    // --------------------------------------------------
    // 5. Admin dashboard data
    // --------------------------------------------------

    it("loads admin user data and displays the user count", async () => {
        renderPage();

        expect(
            await screen.findByText("ECRMS Test Project")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/auth/admin/users"
        );

        const totalUsersLabel = screen.getByText("Total Users");

        const summaryCard = totalUsersLabel.closest(
            ".common-summary-card"
        );

        expect(summaryCard).not.toBeNull();

        expect(
            within(summaryCard).getByText("2")
        ).toBeInTheDocument();
    });

    // --------------------------------------------------
    // 6. Reviewer dashboard data
    // --------------------------------------------------

    it("loads reviewer pending review data", async () => {
        useAuth.mockReturnValue({
            user: makeUser(["REVIEWER"]),
        });

        renderPage();

        expect(
            await screen.findByText("Pending Reviews")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/review/pending"
        );
    });

    // --------------------------------------------------
    // 7. Approver dashboard data
    // --------------------------------------------------

    it("loads approver pending approval data", async () => {
        useAuth.mockReturnValue({
            user: makeUser(["APPROVER"]),
        });

        renderPage();

        expect(
            await screen.findByText("Pending Approvals")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/approval/pending"
        );
    });

    // --------------------------------------------------
    // 8. Release Manager dashboard data
    // --------------------------------------------------

    it("loads release manager pending deployment data", async () => {
        useAuth.mockReturnValue({
            user: makeUser(["RELEASE_MANAGER"]),
        });

        renderPage();

        expect(
            await screen.findByText("Pending Deployments")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/deployment/pending"
        );
    });

    // --------------------------------------------------
    // 9. API error handling
    // --------------------------------------------------

    it("shows an error when the projects request fails", async () => {
        api.get.mockImplementation((url) => {
            if (url === "/projects/all") {
                return Promise.reject(
                    new Error("Project request failed")
                );
            }

            if (url === "/auth/admin/users") {
                return Promise.resolve({
                    data: [],
                });
            }

            return Promise.resolve({
                data: [],
            });
        });

        const errorSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});

        renderPage();

        expect(
            await screen.findByText(
                "Unable to load project information."
            )
        ).toBeInTheDocument();

        errorSpy.mockRestore();
    });

    // --------------------------------------------------
    // 10. Empty project state
    // --------------------------------------------------

    it("shows the no-projects state when projects API returns an empty array", async () => {
        api.get.mockImplementation((url) => {
            if (url === "/projects/all") {
                return Promise.resolve({
                    data: [],
                });
            }

            if (url === "/auth/admin/users") {
                return Promise.resolve({
                    data: [],
                });
            }

            return Promise.resolve({
                data: [],
            });
        });

        renderPage();

        expect(
            await screen.findByText("No Projects Found")
        ).toBeInTheDocument();
    });
});
