
import {
    render,
    screen,
    waitFor,
    fireEvent,
    cleanup,
} from "@testing-library/react";

import "@testing-library/jest-dom";
import {
    describe,
    test,
    expect,
    beforeEach,
    afterEach,
    vi,
} from "vitest";

import AdminChangeRequestManagement from "../pages/AdminChangeRequestManagement";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

/* --------------------------------------------------
   MOCKS
-------------------------------------------------- */

vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
    },
}));

vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

/* --------------------------------------------------
   MOCK DATA
-------------------------------------------------- */

const mockAdmin = {
    id: "1",
    name: "Admin User",
    roles: ["ADMIN"],
};

const mockAuditLogs = [
    {
        id: "log-1",
        entity_type: "CHANGE_REQUEST",
        entity_id: "cr-12345678-abcd",
        actor_id: "2",
        action: "CREATE",
        created_at: "2026-12-20T10:00:00Z",
        details: {
            title: "Login Feature Update",
            project_id: "101",
            status: "PENDING",
        },
        ip_address: "192.168.1.10",
    },
    {
        id: "log-2",
        entity_type: "CHANGE_REQUEST",
        entity_id: "cr-12345678-abcd",
        actor_id: "3",
        action: "APPROVE",
        created_at: "2026-12-21T11:00:00Z",
        details: {
            new_status: "APPROVED",
            comment: "Reviewed successfully",
        },
    },
    {
        id: "log-3",
        entity_type: "DEPLOYMENT",
        entity_id: "deployment-1",
        actor_id: "1",
        action: "DEPLOY",
        created_at: "2026-12-22T12:00:00Z",
        details: {
            change_request_id: "cr-12345678-abcd",
            environment: "Production",
        },
    },
    {
        id: "log-4",
        entity_type: "CHANGE_REQUEST",
        entity_id: "cr-87654321-abcd",
        actor_id: "2",
        action: "CREATE",
        created_at: "2026-12-19T09:00:00Z",
        details: {
            title: "Dashboard Enhancement",
            project_id: "102",
            status: "PENDING",
        },
    },
];

const mockProjects = [
    {
        id: "101",
        name: "ECRMS Development",
    },
    {
        id: "102",
        name: "Testing Project",
    },
];

const mockUsers = [
    {
        id: 1,
        name: "Admin User",
    },
    {
        id: 2,
        name: "Developer User",
    },
    {
        id: 3,
        name: "Reviewer User",
    },
];

/* --------------------------------------------------
   API MOCK CONFIGURATION
-------------------------------------------------- */

const setupApi = ({
    auditLogs = mockAuditLogs,
    projects = mockProjects,
    users = mockUsers,
    auditError = null,
    projectError = null,
    userError = null,
    auditObject = false,
} = {}) => {
    api.get.mockImplementation((url) => {
        switch (url) {
            case "/change-requests/audit-logs":
                if (auditError) {
                    return Promise.reject(auditError);
                }

                return Promise.resolve({
                    data: auditObject
                        ? { audit_logs: auditLogs }
                        : auditLogs,
                });

            case "/projects/all":
                if (projectError) {
                    return Promise.reject(projectError);
                }

                return Promise.resolve({
                    data: projects,
                });

            case "/auth/admin/users":
                if (userError) {
                    return Promise.reject(userError);
                }

                return Promise.resolve({
                    data: users,
                });

            default:
                return Promise.reject(
                    new Error(`Unexpected API endpoint: ${url}`)
                );
        }
    });
};

/* --------------------------------------------------
   HELPER FUNCTIONS
-------------------------------------------------- */

const renderPage = (user = mockAdmin) => {
    useAuth.mockReturnValue({ user });

    return render(<AdminChangeRequestManagement />);
};

// Wait for the component's async request to finish. This works for normal,
// empty, custom-fixture and error API responses.
const waitForHistory = async () => {
    await waitFor(() => {
        expect(
            screen.queryByText("Loading change request history...")
        ).not.toBeInTheDocument();
    });
};

const getSearchInput = () =>
    screen.getByPlaceholderText(
        "Search title, project, status or ID"
    );

const getActivityFilter = () =>
    screen.getByRole("combobox", {
        name: "Filter by activity",
    });

/* --------------------------------------------------
   TESTS
-------------------------------------------------- */

describe("AdminChangeRequestManagement", () => {
    beforeEach(() => {
        vi.clearAllMocks();

        useAuth.mockReturnValue({
            user: mockAdmin,
        });

        setupApi();
    });

    afterEach(() => {
        cleanup();
    });

    /* ----------------------------------------------
       1. PAGE RENDERING
    ---------------------------------------------- */

    test("should render the admin change request page", async () => {
        renderPage();

        expect(
            screen.getByRole("heading", {
                name: "Change Request History",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText("ADMINISTRATION")
        ).toBeInTheDocument();

        expect(
            screen.getByText(
                "Review change request activity across all projects."
            )
        ).toBeInTheDocument();

        await waitForHistory();
    });

    test("should display refresh button", async () => {
        renderPage();

        expect(
            screen.getByRole("button", {
                name: /Refresh/i,
            })
        ).toBeInTheDocument();

        await waitForHistory();
    });

    test("should display admin access denied for non-admin user", () => {
        renderPage({
            id: "2",
            name: "Developer User",
            roles: ["DEVELOPER"],
        });

        expect(
            screen.getByRole("heading", {
                name: "Admin access required",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText(
                "You do not have permission to view all change request history."
            )
        ).toBeInTheDocument();

        expect(api.get).not.toHaveBeenCalled();
    });

    test("should allow admin role with lowercase and spaces", async () => {
        renderPage({
            id: "1",
            name: "Admin User",
            roles: [" admin "],
        });

        await waitForHistory();

        expect(
            screen.getAllByText("Login Feature Update")[0]
        ).toBeInTheDocument();
    });

    test("should deny access when user has no admin role", () => {
        renderPage({
            id: "2",
            name: "Developer User",
            roles: ["USER"],
        });

        expect(
            screen.getByText("Admin access required")
        ).toBeInTheDocument();

        expect(api.get).not.toHaveBeenCalled();
    });

    /* ----------------------------------------------
       2. API CALLS
    ---------------------------------------------- */

    test("should call the audit log API", async () => {
        renderPage();

        await waitFor(() => {
            expect(api.get).toHaveBeenCalledWith(
                "/change-requests/audit-logs"
            );
        });
    });

    test("should call the projects API", async () => {
        renderPage();

        await waitFor(() => {
            expect(api.get).toHaveBeenCalledWith(
                "/projects/all"
            );
        });
    });

    test("should call the admin users API", async () => {
        renderPage();

        await waitFor(() => {
            expect(api.get).toHaveBeenCalledWith(
                "/auth/admin/users"
            );
        });
    });

    test("should load all three APIs", async () => {
        renderPage();

        await waitForHistory();

        expect(api.get).toHaveBeenCalledTimes(3);
    });

    /* ----------------------------------------------
       3. REQUEST HISTORY
    ---------------------------------------------- */

    test("should display change request titles", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getByText("Dashboard Enhancement")
        ).toBeInTheDocument();
    });

    test("should group deployment event under its change request", async () => {
        renderPage();

        await waitForHistory();

        const loginRequest = screen.getAllByText(
            "Login Feature Update"
        );

        expect(loginRequest.length).toBeGreaterThan(0);

        expect(
            screen.getByText("Production")
        ).toBeInTheDocument();
    });

    test("should display project names", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getAllByText("ECRMS Development").length
        ).toBeGreaterThan(0);

        expect(
            screen.getByText("Testing Project")
        ).toBeInTheDocument();
    });

    test("should display the latest request status", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getAllByText("APPROVED").length
        ).toBeGreaterThan(0);
    });

    test("should display the correct request count", async () => {
        renderPage();

        await waitForHistory();

        const summary = screen
            .getByText("Requests with history")
            .parentElement;

        expect(summary).toHaveTextContent("2");
    });

    test("should display the correct activity count", async () => {
        renderPage();

        await waitForHistory();

        const summary = screen
            .getByText("Recorded activities")
            .parentElement;

        expect(summary).toHaveTextContent("4");
    });

    test("should display the correct project count", async () => {
        renderPage();

        await waitForHistory();

        const summary = screen
            .getByText("Projects represented")
            .parentElement;

        expect(summary).toHaveTextContent("2");
    });

    /* ----------------------------------------------
       4. SEARCH FUNCTIONALITY
    ---------------------------------------------- */

    test("should search requests by title", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getSearchInput(), {
            target: {
                value: "Dashboard",
            },
        });

        expect(
            screen.getByText("Dashboard Enhancement")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Login Feature Update")
        ).not.toBeInTheDocument();
    });

    test("should search requests by project name", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getSearchInput(), {
            target: {
                value: "Testing Project",
            },
        });

        expect(
            screen.getByText("Dashboard Enhancement")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Login Feature Update")
        ).not.toBeInTheDocument();
    });

    test("should search requests by status", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getSearchInput(), {
            target: {
                value: "APPROVED",
            },
        });

        expect(
            screen.getAllByText("Login Feature Update").length
        ).toBeGreaterThan(0);

        expect(
            screen.queryByText("Dashboard Enhancement")
        ).not.toBeInTheDocument();
    });

    test("should search requests by request ID", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getSearchInput(), {
            target: {
                value: "cr-87654321",
            },
        });

        expect(
            screen.getByText("Dashboard Enhancement")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Login Feature Update")
        ).not.toBeInTheDocument();
    });

    test("should display empty state for unmatched search", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getSearchInput(), {
            target: {
                value: "Unknown Request",
            },
        });

        expect(
            screen.getByText("No change request history found")
        ).toBeInTheDocument();
    });

    test("should restore requests when search is cleared", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getSearchInput(), {
            target: {
                value: "Dashboard",
            },
        });

        expect(
            screen.queryByText("Login Feature Update")
        ).not.toBeInTheDocument();

        fireEvent.change(getSearchInput(), {
            target: {
                value: "",
            },
        });

        expect(
            screen.getByText("Dashboard Enhancement")
        ).toBeInTheDocument();

        expect(
            screen.getAllByText("Login Feature Update")[0]
        ).toBeInTheDocument();
    });

    /* ----------------------------------------------
       5. ACTIVITY FILTER
    ---------------------------------------------- */

    test("should display activity filter options", async () => {
        renderPage();

        await waitForHistory();

        const filter = getActivityFilter();

        expect(
            filter.querySelector('option[value="ALL"]')
        ).toBeInTheDocument();

        expect(
            filter.querySelector('option[value="CREATE"]')
        ).toBeInTheDocument();

        expect(
            filter.querySelector('option[value="APPROVE"]')
        ).toBeInTheDocument();

        expect(
            filter.querySelector('option[value="DEPLOY"]')
        ).toBeInTheDocument();
    });

    test("should filter requests by APPROVE activity", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getActivityFilter(), {
            target: {
                value: "APPROVE",
            },
        });

        expect(
            screen.getAllByText("Login Feature Update")[0]
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Dashboard Enhancement")
        ).not.toBeInTheDocument();
    });

    test("should filter requests by DEPLOY activity", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getActivityFilter(), {
            target: {
                value: "DEPLOY",
            },
        });

        expect(
            screen.getAllByText("Login Feature Update")[0]
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Dashboard Enhancement")
        ).not.toBeInTheDocument();
    });

    test("should display all requests when ALL is selected", async () => {
        renderPage();

        await waitForHistory();

        fireEvent.change(getActivityFilter(), {
            target: {
                value: "APPROVE",
            },
        });

        fireEvent.change(getActivityFilter(), {
            target: {
                value: "ALL",
            },
        });

        expect(
            screen.getAllByText("Login Feature Update")[0]
        ).toBeInTheDocument();

        expect(
            screen.getByText("Dashboard Enhancement")
        ).toBeInTheDocument();
    });

    /* ----------------------------------------------
       6. SELECTED REQUEST DETAILS
    ---------------------------------------------- */

    test("should automatically select the first request", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getByRole("heading", {
                name: "Login Feature Update",
            })
        ).toBeInTheDocument();
    });

    test("should display the activity timeline", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getByRole("heading", {
                name: "Activity timeline",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText("Newest first")
        ).toBeInTheDocument();
    });

    test("should display actor names", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getByText("Reviewer User")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Admin User")
        ).toBeInTheDocument();
    });

    test("should display event details", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getByText("Reviewed successfully")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Production")
        ).toBeInTheDocument();

        expect(
            screen.getByText("192.168.1.10")
        ).toBeInTheDocument();
    });

    test("should display the selected request project", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getAllByText("ECRMS Development").length
        ).toBeGreaterThan(0);
    });

    test("should select another request when clicked", async () => {
        renderPage();

        await waitForHistory();

        const dashboardButton = screen
            .getByText("Dashboard Enhancement")
            .closest("button");

        expect(dashboardButton).not.toBeNull();

        fireEvent.click(dashboardButton);

        expect(
            screen.getByRole("heading", {
                name: "Dashboard Enhancement",
            })
        ).toBeInTheDocument();
    });

    /* ----------------------------------------------
       7. API ERROR HANDLING
    ---------------------------------------------- */

    test("should display error when audit API fails", async () => {
        setupApi({
            auditError: new Error("Audit API failed"),
        });

        renderPage();

        expect(
            await screen.findByText(
                "Unable to load change request audit history."
            )
        ).toBeInTheDocument();
    });

    test("should display backend error detail when available", async () => {
        setupApi({
            auditError: {
                response: {
                    data: {
                        detail: "Permission denied",
                    },
                },
            },
        });

        renderPage();

        expect(
            await screen.findByText("Permission denied")
        ).toBeInTheDocument();
    });

    test("should continue loading when project API fails", async () => {
        setupApi({
            projectError: new Error("Project API failed"),
        });

        renderPage();

        await waitForHistory();

        expect(
            screen.getByText("Dashboard Enhancement")
        ).toBeInTheDocument();
    });

    test("should continue loading when users API fails", async () => {
        setupApi({
            userError: new Error("Users API failed"),
        });

        renderPage();

        await waitForHistory();

        expect(
            screen.getAllByText("Login Feature Update")[0]
        ).toBeInTheDocument();
    });

    /* ----------------------------------------------
       8. EMPTY DATA HANDLING
    ---------------------------------------------- */

    test("should display empty state when audit logs are empty", async () => {
        setupApi({
            auditLogs: [],
        });

        renderPage();

        expect(
            await screen.findByText(
                "No change request history found"
            )
        ).toBeInTheDocument();

        expect(
            screen.getByText("Requests with history").parentElement
        ).toHaveTextContent("0");
    });

    test("should support audit_logs response object", async () => {
        setupApi({
            auditObject: true,
        });

        renderPage();

        await waitForHistory();

        expect(
            screen.getByText("Dashboard Enhancement")
        ).toBeInTheDocument();
    });

    test("should ignore unrelated audit event types", async () => {
        setupApi({
            auditLogs: [
                {
                    id: "log-user-1",
                    entity_type: "USER",
                    entity_id: "user-1",
                    actor_id: "2",
                    action: "UPDATE",
                    created_at: "2026-12-20T10:00:00Z",
                    details: {},
                },
            ],
        });

        renderPage();

        expect(
            await screen.findByText(
                "No change request history found"
            )
        ).toBeInTheDocument();
    });

    test("should display fallback request title when title is missing", async () => {
        setupApi({
            auditLogs: [
                {
                    id: "log-fallback",
                    entity_type: "CHANGE_REQUEST",
                    entity_id: "cr-fallback-123",
                    actor_id: "2",
                    action: "UPDATE",
                    created_at: "2026-12-20T10:00:00Z",
                    details: {
                        status: "PENDING",
                    },
                },
            ],
        });

        renderPage();

        expect(
            await screen.findByRole("heading", {
                name: "Change request",
            })
        ).toBeInTheDocument();
    });

    /* ----------------------------------------------
       9. ID HANDLING
    ---------------------------------------------- */

    test("should display string project IDs and project count", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getByRole("heading", {
                name: "Login Feature Update",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText("Projects represented").parentElement
        ).toHaveTextContent("2");
    });

    test("should display fallback actor ID when actor name is unavailable", async () => {
        setupApi({
            users: [
                {
                    id: "1",
                    name: "Admin User",
                },
            ],
        });

        renderPage();

        await waitForHistory();

        expect(
            screen.getByText("2…")
        ).toBeInTheDocument();
    });

    test("should handle missing project ID", async () => {
        setupApi({
            auditLogs: [
                {
                    id: "log-no-project",
                    entity_type: "CHANGE_REQUEST",
                    entity_id: "cr-no-project",
                    actor_id: "2",
                    action: "CREATE",
                    created_at: "2026-12-20T10:00:00Z",
                    details: {
                        title: "Request Without Project",
                        status: "PENDING",
                    },
                },
            ],
        });

        renderPage();
        await waitForHistory();

        expect(
            screen.getAllByText("Request Without Project")[0]
        ).toBeInTheDocument();

        expect(
            screen.getByText("Projects represented").parentElement
        ).toHaveTextContent("0");
    });

    /* ----------------------------------------------
       10. INFORMATION NOTE
    ---------------------------------------------- */

    test("should display the audit API information note", async () => {
        renderPage();

        await waitForHistory();

        expect(
            screen.getByText(/This page displays information recorded/)
        ).toBeInTheDocument();
    });
});
