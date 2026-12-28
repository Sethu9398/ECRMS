
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

import RoleBasedDashboard from "../components/RoleBasedDashboard";
import { useAuth } from "../context/AuthContext";
import { useRole } from "../context/RoleContext";

// Mock authentication context
vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

// Mock role context
vi.mock("../context/RoleContext", () => ({
    useRole: vi.fn(),
}));

// All five dashboard imports resolve to CommonDashboard.jsx.
// Mock that resolved module so these tests focus on RoleBasedDashboard.
vi.mock("../pages/dashboards/CommonDashboard.jsx", () => ({
    default: () => <div data-testid="mock-dashboard">Common Dashboard</div>,
}));

describe("RoleBasedDashboard", () => {
    let mockSetActiveRole;

    const createUser = (roles = ["ADMIN"]) => ({
        id: 1,
        name: "Test User",
        email: "test@example.com",
        roles,
    });

    beforeEach(() => {
        vi.clearAllMocks();

        mockSetActiveRole = vi.fn();

        useAuth.mockReturnValue({
            user: createUser(),
        });

        useRole.mockReturnValue({
            activeRole: null,
            setActiveRole: mockSetActiveRole,
        });
    });

    const renderComponent = () => {
        return render(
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
    };

    // --------------------------------------------------
    // 1. Unauthorized users
    // --------------------------------------------------

    it("redirects to unauthorized when user has no roles", () => {
        useAuth.mockReturnValue({
            user: createUser([]),
        });

        renderComponent();

        expect(
            screen.getByText("Unauthorized Page")
        ).toBeInTheDocument();
    });

    it("redirects to unauthorized when user is null", () => {
        useAuth.mockReturnValue({
            user: null,
        });

        renderComponent();

        expect(
            screen.getByText("Unauthorized Page")
        ).toBeInTheDocument();
    });

    it("redirects when user has only unsupported roles", () => {
        useAuth.mockReturnValue({
            user: createUser(["GUEST", "UNKNOWN"]),
        });

        renderComponent();

        expect(
            screen.getByText("Unauthorized Page")
        ).toBeInTheDocument();
    });

    // --------------------------------------------------
    // 2. Single-role dashboard
    // --------------------------------------------------

    it.each([
        "ADMIN",
        "DEVELOPER",
        "RELEASE_MANAGER",
        "APPROVER",
        "REVIEWER",
    ])("automatically renders dashboard for %s role", (role) => {
        useAuth.mockReturnValue({
            user: createUser([role]),
        });

        renderComponent();

        expect(
            screen.getByTestId("mock-dashboard")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Choose Your Dashboard")
        ).not.toBeInTheDocument();
    });

    // --------------------------------------------------
    // 3. Role normalization
    // --------------------------------------------------

    it("converts lowercase roles to uppercase", () => {
        useAuth.mockReturnValue({
            user: createUser(["admin"]),
        });

        renderComponent();

        expect(
            screen.getByTestId("mock-dashboard")
        ).toBeInTheDocument();
    });

    it("normalizes roles containing hyphens", () => {
        useAuth.mockReturnValue({
            user: createUser(["release-manager"]),
        });

        renderComponent();

        expect(
            screen.getByTestId("mock-dashboard")
        ).toBeInTheDocument();
    });

    it("normalizes roles containing spaces", () => {
        useAuth.mockReturnValue({
            user: createUser(["release manager"]),
        });

        renderComponent();

        expect(
            screen.getByTestId("mock-dashboard")
        ).toBeInTheDocument();
    });

    it("ignores unsupported roles when a supported role exists", () => {
        useAuth.mockReturnValue({
            user: createUser(["GUEST", "ADMIN"]),
        });

        renderComponent();

        expect(
            screen.getByTestId("mock-dashboard")
        ).toBeInTheDocument();
    });

    // --------------------------------------------------
    // 4. Multiple-role selection screen
    // --------------------------------------------------

    it("shows role selection when user has multiple supported roles", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "DEVELOPER"]),
        });

        renderComponent();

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
    });

    it("does not render a dashboard before a role is selected", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "DEVELOPER"]),
        });

        renderComponent();

        expect(
            screen.queryByTestId("mock-dashboard")
        ).not.toBeInTheDocument();
    });

    it("removes duplicate roles from the selection list", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "ADMIN", "DEVELOPER"]),
        });

        renderComponent();

        expect(
            screen.getAllByRole("button", {
                name: /ADMIN Open Dashboard/i,
            })
        ).toHaveLength(1);
    });

    // --------------------------------------------------
    // 5. Selecting a role
    // --------------------------------------------------

    it("calls setActiveRole with ADMIN when ADMIN is selected", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "DEVELOPER"]),
        });

        renderComponent();

        fireEvent.click(
            screen.getByRole("button", {
                name: /ADMIN Open Dashboard/i,
            })
        );

        expect(mockSetActiveRole).toHaveBeenCalledWith("ADMIN");
    });

    it("calls setActiveRole with DEVELOPER when DEVELOPER is selected", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "DEVELOPER"]),
        });

        renderComponent();

        fireEvent.click(
            screen.getByRole("button", {
                name: /DEVELOPER Open Dashboard/i,
            })
        );

        expect(mockSetActiveRole).toHaveBeenCalledWith("DEVELOPER");
    });

    // --------------------------------------------------
    // 6. Active role dashboard
    // --------------------------------------------------

    it("renders dashboard when activeRole is valid", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "DEVELOPER"]),
        });

        useRole.mockReturnValue({
            activeRole: "ADMIN",
            setActiveRole: mockSetActiveRole,
        });

        renderComponent();

        expect(
            screen.getByTestId("mock-dashboard")
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", {
                name: "Switch Role",
            })
        ).toBeInTheDocument();
    });

    it("renders role selection when activeRole is null", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "DEVELOPER"]),
        });

        useRole.mockReturnValue({
            activeRole: null,
            setActiveRole: mockSetActiveRole,
        });

        renderComponent();

        expect(
            screen.getByText("Choose Your Dashboard")
        ).toBeInTheDocument();
    });

    it("renders role selection when activeRole is not available to the user", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "DEVELOPER"]),
        });

        useRole.mockReturnValue({
            activeRole: "REVIEWER",
            setActiveRole: mockSetActiveRole,
        });

        renderComponent();

        expect(
            screen.getByText("Choose Your Dashboard")
        ).toBeInTheDocument();

        expect(
            screen.queryByTestId("mock-dashboard")
        ).not.toBeInTheDocument();
    });

    // --------------------------------------------------
    // 7. Switch Role functionality
    // --------------------------------------------------

    it("calls setActiveRole with null when Switch Role is clicked", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN", "DEVELOPER"]),
        });

        useRole.mockReturnValue({
            activeRole: "ADMIN",
            setActiveRole: mockSetActiveRole,
        });

        renderComponent();

        fireEvent.click(
            screen.getByRole("button", {
                name: "Switch Role",
            })
        );

        expect(mockSetActiveRole).toHaveBeenCalledWith(null);
    });

    // --------------------------------------------------
    // 8. Single role does not show Switch Role
    // --------------------------------------------------

    it("does not show Switch Role when user has only one role", () => {
        useAuth.mockReturnValue({
            user: createUser(["ADMIN"]),
        });

        renderComponent();

        expect(
            screen.queryByRole("button", {
                name: "Switch Role",
            })
        ).not.toBeInTheDocument();
    });
});
