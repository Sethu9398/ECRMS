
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
    waitFor,
    within,
} from "@testing-library/react";

import userEvent from "@testing-library/user-event";

import UserManagement from "../pages/UserManagement";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

// Mock authentication context
vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

// Mock API service
vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        patch: vi.fn(),
        put: vi.fn(),
    },
}));

// Mock users
const mockUsers = [
    {
        id: 1,
        name: "Admin User",
        email: "admin@example.com",
        roles: ["ADMIN"],
        is_active: true,
    },
    {
        id: 2,
        name: "Developer User",
        email: "developer@example.com",
        roles: ["DEVELOPER"],
        is_active: true,
    },
    {
        id: 3,
        name: "Reviewer User",
        email: "reviewer@example.com",
        roles: ["REVIEWER"],
        is_active: false,
    },
];

// Mock roles
const mockRoles = [
    {
        id: "role-1",
        code: "ADMIN",
        name: "Administrator",
    },
    {
        id: "role-2",
        code: "DEVELOPER",
        name: "Developer",
    },
    {
        id: "role-3",
        code: "REVIEWER",
        name: "Reviewer",
    },
    {
        id: "role-4",
        code: "APPROVER",
        name: "Approver",
    },
];

// Mock initial API requests
function mockInitialAPI(users = mockUsers) {
    api.get.mockImplementation((url) => {
        if (url === "/auth/admin/users") {
            return Promise.resolve({
                data: users,
            });
        }

        if (url === "/roles/") {
            return Promise.resolve({
                data: mockRoles,
            });
        }

        return Promise.resolve({
            data: [],
        });
    });
}

// Render User Management component
function renderUserManagement() {
    useAuth.mockReturnValue({
        user: {
            id: 1,
            name: "Admin User",
            email: "admin@example.com",
            roles: ["ADMIN"],
        },
    });

    return render(<UserManagement />);
}

describe("ECRMS User Management Testing", () => {

    beforeEach(() => {
        vi.clearAllMocks();
        mockInitialAPI();
    });

    // Test 1: Page rendering
    it("should render User Management page successfully", async () => {

        renderUserManagement();

        expect(
            screen.getByRole("heading", {
                name: "User Management",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText("ADMINISTRATION")
        ).toBeInTheDocument();

        expect(
            await screen.findByText("Developer User")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Reviewer User")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith(
            "/auth/admin/users"
        );

        expect(api.get).toHaveBeenCalledWith("/roles/");
    });

    // Test 2: User summary
    it("should display total, active and inactive user counts", async () => {

        renderUserManagement();

        await screen.findByText("Developer User");

        const totalCard = screen
            .getByText("Total Users")
            .parentElement;

        const activeCard = screen
            .getByText("Active Users")
            .parentElement;

        const inactiveCard = screen
            .getByText("Inactive Users")
            .parentElement;

        expect(totalCard).toHaveTextContent("3");
        expect(activeCard).toHaveTextContent("2");
        expect(inactiveCard).toHaveTextContent("1");
    });

    // Test 3: Search users
    it("should filter users by name and email", async () => {

        const user = userEvent.setup();

        renderUserManagement();

        await screen.findByText("Developer User");

        const searchInput = screen.getByPlaceholderText(
            "Search by name or email..."
        );

        await user.type(searchInput, "developer");

        expect(
            screen.getByText("Developer User")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Reviewer User")
        ).not.toBeInTheDocument();

        await user.clear(searchInput);

        await user.type(
            searchInput,
            "reviewer@example.com"
        );

        expect(
            screen.getByText("Reviewer User")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Developer User")
        ).not.toBeInTheDocument();
    });

    // Test 4: Status filtering
    it("should filter active and inactive users", async () => {

        const user = userEvent.setup();

        renderUserManagement();

        await screen.findByText("Developer User");

        const statusFilter = screen.getByRole("combobox");

        await user.selectOptions(
            statusFilter,
            "ACTIVE"
        );

        expect(
            screen.getByText("Developer User")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Reviewer User")
        ).not.toBeInTheDocument();

        await user.selectOptions(
            statusFilter,
            "INACTIVE"
        );

        expect(
            screen.getByText("Reviewer User")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Developer User")
        ).not.toBeInTheDocument();
    });

    // Test 5: Empty users
    it("should display no users message when user list is empty", async () => {

        mockInitialAPI([]);

        renderUserManagement();

        expect(
            await screen.findByText("No Users Found")
        ).toBeInTheDocument();

        expect(
            screen.getByText(
                "Try changing your search or status filter."
            )
        ).toBeInTheDocument();
    });

    // Test 6: API error
    it("should display error when user API fails", async () => {

        const consoleSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});

        api.get.mockImplementation((url) => {
            if (url === "/auth/admin/users") {
                return Promise.reject(
                    new Error("User API failed")
                );
            }

            return Promise.resolve({
                data: mockRoles,
            });
        });

        renderUserManagement();

        expect(
            await screen.findByText(
                "Unable to load users. Please try again."
            )
        ).toBeInTheDocument();

        consoleSpy.mockRestore();
    });

    // Test 7: Create user modal
    it("should open create user modal and display assignable roles", async () => {

        const user = userEvent.setup();

        renderUserManagement();

        await screen.findByText("Developer User");

        await user.click(
            screen.getByRole("button", {
                name: /Create New User/,
            })
        );

        expect(
            screen.getByRole("dialog")
        ).toBeInTheDocument();

        expect(
            screen.getByRole("heading", {
                name: "Create New User",
            })
        ).toBeInTheDocument();

        const roleSelect = screen.getByLabelText(
            "Assign Roles"
        );

        expect(
            await screen.findByRole("option", {
                name: "Developer (DEVELOPER)",
            })
        ).toBeInTheDocument();

        expect(
            screen.queryByRole("option", {
                name: "Administrator (ADMIN)",
            })
        ).not.toBeInTheDocument();

        expect(roleSelect).toBeInTheDocument();
    });

    // Test 8: Role validation
    it("should display error when no role is selected", async () => {

        const user = userEvent.setup();

        renderUserManagement();

        await screen.findByText("Developer User");

        await user.click(
            screen.getByRole("button", {
                name: /Create New User/,
            })
        );

        await user.type(
            screen.getByPlaceholderText("Enter full name"),
            "New Developer"
        );

        await user.type(
            screen.getByPlaceholderText("Enter email address"),
            "newdeveloper@example.com"
        );

        await user.type(
            screen.getByPlaceholderText("Enter password"),
            "password123"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Create User",
            })
        );

        expect(
            screen.getByText(
                "Please select at least one role."
            )
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // Test 9: Successful user creation
    it("should create a new user successfully", async () => {

        const user = userEvent.setup();

        const alertSpy = vi
            .spyOn(window, "alert")
            .mockImplementation(() => {});

        api.post.mockResolvedValue({
            data: {
                id: 10,
                message: "User created successfully",
            },
        });

        renderUserManagement();

        await screen.findByText("Developer User");

        await user.click(
            screen.getByRole("button", {
                name: /Create New User/,
            })
        );

        await user.type(
            screen.getByPlaceholderText("Enter full name"),
            "New Developer"
        );

        await user.type(
            screen.getByPlaceholderText("Enter email address"),
            " NEWDEVELOPER@EXAMPLE.COM "
        );

        await user.type(
            screen.getByPlaceholderText("Enter password"),
            "password123"
        );

        await user.selectOptions(
            screen.getByLabelText("Assign Roles"),
            "role-2"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Create User",
            })
        );

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                "/auth/admin/create-user",
                {
                    name: "New Developer",
                    email: "newdeveloper@example.com",
                    password: "password123",
                    role_id: "role-2",
                }
            );
        });

        await waitFor(() => {
            expect(alertSpy).toHaveBeenCalledWith(
                "User created successfully!"
            );
        });

        expect(
            screen.queryByRole("dialog")
        ).not.toBeInTheDocument();

        alertSpy.mockRestore();
    });

    // Test 10: Deactivate user
    it("should deactivate user successfully", async () => {

        const user = userEvent.setup();

        const confirmSpy = vi
            .spyOn(window, "confirm")
            .mockReturnValue(true);

        api.patch.mockResolvedValue({
            data: {
                message: "User status updated",
            },
        });

        renderUserManagement();

        await screen.findByText("Developer User");

        // Select the Developer's table row
        const developerRow = screen
            .getByText("Developer User")
            .closest("tr");

        // Select Deactivate button inside that row
        const deactivateButton = within(
            developerRow
        ).getByRole("button", {
            name: "Deactivate",
        });

        await user.click(deactivateButton);

        await waitFor(() => {
            expect(api.patch).toHaveBeenCalledWith(
                "/auth/admin/users/2/status",
                {
                    is_active: false,
                }
            );
        });

        expect(confirmSpy).toHaveBeenCalled();

        confirmSpy.mockRestore();
    });

    // Test 11: Cancel deactivation
    it("should not update user when confirmation is cancelled", async () => {

        const user = userEvent.setup();

        const confirmSpy = vi
            .spyOn(window, "confirm")
            .mockReturnValue(false);

        renderUserManagement();

        await screen.findByText("Developer User");

        // Select the Developer's table row
        const developerRow = screen
            .getByText("Developer User")
            .closest("tr");

        const deactivateButton = within(
            developerRow
        ).getByRole("button", {
            name: "Deactivate",
        });

        await user.click(deactivateButton);

        expect(confirmSpy).toHaveBeenCalled();

        expect(api.patch).not.toHaveBeenCalled();

        confirmSpy.mockRestore();
    });

    // Test 12: Edit user roles
    it("should update user roles successfully", async () => {

        const user = userEvent.setup();

        const alertSpy = vi
            .spyOn(window, "alert")
            .mockImplementation(() => {});

        api.get.mockImplementation((url) => {

            if (url === "/auth/admin/users") {
                return Promise.resolve({
                    data: mockUsers,
                });
            }

            if (url === "/roles/") {
                return Promise.resolve({
                    data: mockRoles,
                });
            }

            if (url === "/auth/admin/users/2/roles") {
                return Promise.resolve({
                    data: {
                        roles: [
                            {
                                role_id: "role-2",
                            },
                        ],
                    },
                });
            }

            return Promise.resolve({
                data: [],
            });
        });

        api.put.mockResolvedValue({
            data: {
                message: "Roles updated successfully",
            },
        });

        renderUserManagement();

        await screen.findByText("Developer User");

        // Select the Developer's table row
        const developerRow = screen
            .getByText("Developer User")
            .closest("tr");

        // Click only the Developer's Edit Roles button
        await user.click(
            within(developerRow).getByRole(
                "button",
                {
                    name: "Edit Roles",
                }
            )
        );

        expect(
            await screen.findByRole("heading", {
                name: "Edit User Roles",
            })
        ).toBeInTheDocument();

        const roleSelect = await screen.findByLabelText(
            "Assign Roles"
        );

        await user.selectOptions(
            roleSelect,
            ["role-2", "role-3"]
        );

        await user.click(
            screen.getByRole("button", {
                name: "Save Roles",
            })
        );

        await waitFor(() => {
            expect(api.put).toHaveBeenCalledWith(
                "/auth/admin/users/2/roles",
                {
                    role_ids: ["role-2", "role-3"],
                }
            );
        });

        expect(alertSpy).toHaveBeenCalledWith(
            "User roles updated successfully. The user must log in again."
        );

        alertSpy.mockRestore();
    });

});
