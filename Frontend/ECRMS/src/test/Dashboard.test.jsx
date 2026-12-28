
import {
    describe,
    it,
    expect,
    vi,
    beforeEach,
} from "vitest";

import {
    render,
    screen,
} from "@testing-library/react";

import CommonDashboard from "../pages/dashboards/CommonDashboard";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

// Mock authentication context
vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

// Mock backend API
vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
    },
}));

// Render dashboard with user information
function renderDashboard(user) {
    useAuth.mockReturnValue({ user });

    return render(<CommonDashboard />);
}

describe("ECRMS Common Dashboard Testing", () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    // Test 1: Dashboard rendering
    it("should render dashboard successfully", async () => {

        api.get.mockResolvedValue({
            data: [],
        });

        renderDashboard({
            id: 1,
            name: "Admin User",
            email: "admin@example.com",
            roles: ["Admin"],
        });

        expect(
            screen.getByText("Welcome back, Admin User!")
        ).toBeInTheDocument();

        expect(
            screen.getByText("ECRMS WORKSPACE")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Administrator")
        ).toBeInTheDocument();

        expect(
            await screen.findByText("No Projects Found")
        ).toBeInTheDocument();
    });

    // Test 2: Admin dashboard
    it("should display admin dashboard information", async () => {

        api.get
            .mockResolvedValueOnce({
                data: [
                    {
                        id: 1,
                        name: "ECRMS Project",
                        is_active: true,
                        developer_ids: [1, 2],
                    },
                    {
                        id: 2,
                        name: "Inactive Project",
                        is_active: false,
                        developer_ids: [],
                    },
                ],
            })
            .mockResolvedValueOnce({
                data: [
                    { id: 1 },
                    { id: 2 },
                    { id: 3 },
                ],
            });

        renderDashboard({
            id: 1,
            name: "Admin User",
            email: "admin@example.com",
            roles: ["Admin"],
        });

        expect(
            await screen.findByText("ECRMS Project")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Total Projects")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Total Users")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Active")
        ).toBeInTheDocument();

        expect(
            screen.getByText("2 Developers")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith("/projects/all");

        expect(api.get).toHaveBeenCalledWith(
            "/auth/admin/users"
        );
    });

    // Test 3: Developer dashboard
    it("should display developer dashboard information", async () => {

        api.get.mockResolvedValue({
            data: [
                {
                    id: 10,
                    name: "Developer Project",
                    is_active: true,
                    developer_ids: [1],
                },
            ],
        });

        renderDashboard({
            id: 2,
            name: "Developer User",
            email: "developer@example.com",
            roles: ["Developer"],
        });

        expect(
            await screen.findByText("Developer Project")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Developer")
        ).toBeInTheDocument();

        expect(
            screen.getByText("My Projects")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/projects/my-projects"
        );
    });

    // Test 4: Reviewer dashboard
    it("should display reviewer pending reviews", async () => {

        api.get
            .mockResolvedValueOnce({
                data: [],
            })
            .mockResolvedValueOnce({
                data: {
                    change_requests: [
                        { id: 1 },
                        { id: 2 },
                    ],
                },
            });

        renderDashboard({
            id: 3,
            name: "Reviewer User",
            email: "reviewer@example.com",
            roles: ["Reviewer"],
        });

        expect(
            await screen.findByText("Pending Reviews")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/review/pending"
        );
    });

    // Test 5: Approver dashboard
    it("should display approver pending approvals", async () => {

        api.get
            .mockResolvedValueOnce({
                data: [],
            })
            .mockResolvedValueOnce({
                data: {
                    change_requests: [
                        { id: 1 },
                    ],
                },
            });

        renderDashboard({
            id: 4,
            name: "Approver User",
            email: "approver@example.com",
            roles: ["Approver"],
        });

        expect(
            await screen.findByText("Pending Approvals")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/approval/pending"
        );
    });

    // Test 6: Release Manager dashboard
    it("should display release manager pending deployments", async () => {

        api.get
            .mockResolvedValueOnce({
                data: [],
            })
            .mockResolvedValueOnce({
                data: {
                    change_requests: [
                        { id: 1 },
                        { id: 2 },
                        { id: 3 },
                    ],
                },
            });

        renderDashboard({
            id: 5,
            name: "Release Manager",
            email: "release@example.com",
            roles: ["Release Manager"],
        });

        expect(
            await screen.findByText("Pending Deployments")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/deployment/pending"
        );
    });

    // Test 7: No projects available
    it("should display no projects message when project list is empty", async () => {

        api.get.mockResolvedValue({
            data: [],
        });

        renderDashboard({
            id: 2,
            name: "Developer User",
            roles: ["Developer"],
        });

        expect(
            await screen.findByText("No Projects Found")
        ).toBeInTheDocument();

        expect(
            screen.getByText(
                "No projects are currently assigned to your account."
            )
        ).toBeInTheDocument();
    });

    // Test 8: Project API error
    it("should display project error when project API fails", async () => {

        const consoleSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});

        api.get.mockRejectedValue(
            new Error("Project API failed")
        );

        renderDashboard({
            id: 1,
            name: "Admin User",
            roles: ["Admin"],
        });

        expect(
            await screen.findByText(
                "Unable to load project information."
            )
        ).toBeInTheDocument();

        expect(consoleSpy).toHaveBeenCalled();

        consoleSpy.mockRestore();
    });

    // Test 9: User not authenticated
    it("should handle missing authenticated user", () => {

        renderDashboard(null);

        expect(
            screen.getByText("Welcome back, User!")
        ).toBeInTheDocument();

        expect(api.get).not.toHaveBeenCalled();
    });

});
