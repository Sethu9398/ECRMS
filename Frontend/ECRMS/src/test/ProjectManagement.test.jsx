
import {
    render,
    screen,
    waitFor,
    fireEvent,
    within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import ProjectManagement from "../pages/ProjectManagement";
import api from "../services/api";

vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
        patch: vi.fn(),
        delete: vi.fn(),
    },
}));

const mockProjects = [
    {
        id: 1,
        name: "ECRMS Development",
        reviewer_id: 3,
        approver_id: 4,
        release_manager_id: 5,
        developer_ids: [2],
        is_active: true,
    },
    {
        id: 2,
        name: "Testing Project",
        reviewer_id: 3,
        approver_id: 4,
        release_manager_id: 5,
        developer_ids: [2, 6],
        is_active: false,
    },
];

const mockUsers = [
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
        is_active: true,
    },
    {
        id: 4,
        name: "Approver User",
        email: "approver@example.com",
        roles: ["APPROVER"],
        is_active: true,
    },
    {
        id: 5,
        name: "Release Manager",
        email: "release@example.com",
        roles: ["RELEASE_MANAGER"],
        is_active: true,
    },
    {
        id: 6,
        name: "Second Developer",
        email: "developer2@example.com",
        roles: ["DEVELOPER"],
        is_active: true,
    },
    {
        id: 7,
        name: "Inactive Developer",
        email: "inactive@example.com",
        roles: ["DEVELOPER"],
        is_active: false,
    },
];

const mockProjectDetails = {
    id: 1,
    name: "ECRMS Development",
    is_active: true,
    reviewer: {
        id: 3,
        name: "Reviewer User",
    },
    approver: {
        id: 4,
        name: "Approver User",
    },
    release_manager: {
        id: 5,
        name: "Release Manager",
    },
    developers: [
        {
            id: 2,
            name: "Developer User",
        },
    ],
};

const setupApi = () => {
    api.get.mockImplementation((url) => {
        if (url === "/projects/all") {
            return Promise.resolve({ data: mockProjects });
        }

        if (url === "/auth/admin/users") {
            return Promise.resolve({ data: mockUsers });
        }

        if (url === "/projects/1") {
            return Promise.resolve({ data: mockProjectDetails });
        }

        return Promise.resolve({ data: [] });
    });

    api.post.mockResolvedValue({
        data: { message: "Project created successfully!" },
    });

    api.put.mockResolvedValue({
        data: { message: "Project updated successfully." },
    });

    api.patch.mockResolvedValue({
        data: { is_active: false },
    });

    api.delete.mockResolvedValue({
        data: { message: "Project deleted successfully." },
    });
};

describe("ECRMS Project Management Testing", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setupApi();
    });

    // 1. Render project management page
    test("should render Project Management page successfully", async () => {
        render(<ProjectManagement />);

        expect(
            screen.getByRole("heading", { name: "Project Management" })
        ).toBeInTheDocument();

        expect(screen.getByText("PROJECT WORKSPACE")).toBeInTheDocument();

        expect(
            screen.getByRole("button", { name: /Create Project/i })
        ).toBeInTheDocument();

        await waitFor(() => {
            expect(
                screen.getByText("ECRMS Development")
            ).toBeInTheDocument();
        });
    });

    // 2. Fetch projects and users
    test("should fetch projects and users from API", async () => {
        render(<ProjectManagement />);

        await waitFor(() => {
            expect(api.get).toHaveBeenCalledWith("/projects/all");
            expect(api.get).toHaveBeenCalledWith("/auth/admin/users");
        });

        expect(screen.getByText("ECRMS Development")).toBeInTheDocument();
        expect(screen.getByText("Testing Project")).toBeInTheDocument();
    });

    // 3. Display project summary counts
    test("should display total, active and inactive project counts", async () => {
        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        expect(
            screen.getByText("Total Projects").parentElement
        ).toHaveTextContent("2");

        expect(
            screen.getByText("Active Projects").parentElement
        ).toHaveTextContent("1");

        expect(
            screen.getByText("Inactive Projects").parentElement
        ).toHaveTextContent("1");
    });

    // 4. Search projects
    test("should filter projects by project name", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const searchInput = screen.getByPlaceholderText(
            "Search projects..."
        );

        await user.type(searchInput, "Testing");

        expect(screen.getByText("Testing Project")).toBeInTheDocument();

        expect(
            screen.queryByText("ECRMS Development")
        ).not.toBeInTheDocument();
    });

    // 5. Display empty search result
    test("should display message when no projects match search", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        await user.type(
            screen.getByPlaceholderText("Search projects..."),
            "Unknown Project"
        );

        expect(screen.getByText("No Projects Found")).toBeInTheDocument();

        expect(
            screen.getByText("No projects match your search.")
        ).toBeInTheDocument();
    });

    // 6. Display empty project list
    test("should display empty message when no projects are available", async () => {
        api.get.mockImplementation((url) => {
            if (url === "/projects/all") {
                return Promise.resolve({ data: [] });
            }

            if (url === "/auth/admin/users") {
                return Promise.resolve({ data: mockUsers });
            }

            return Promise.resolve({ data: [] });
        });

        render(<ProjectManagement />);

        expect(
            await screen.findByText("No Projects Found")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Create your first project to get started.")
        ).toBeInTheDocument();
    });

    // 7. Display API error
    test("should display error when project data loading fails", async () => {
        api.get.mockRejectedValue({
            response: {
                data: {
                    detail: "Unable to load project information",
                },
            },
        });

        render(<ProjectManagement />);

        expect(
            await screen.findByText(
                "Unable to load project information"
            )
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", { name: "Try Again" })
        ).toBeInTheDocument();
    });

    // 8. Refresh project data
    test("should refresh project data when Refresh button is clicked", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const initialCalls = api.get.mock.calls.length;

        await user.click(
            screen.getByRole("button", { name: /Refresh/i })
        );

        await waitFor(() => {
            expect(api.get.mock.calls.length).toBeGreaterThan(
                initialCalls
            );
        });
    });

    // 9. Open create project modal
    test("should open Create Project modal", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        await user.click(
            screen.getByRole("button", { name: /Create Project/i })
        );

        expect(
            screen.getByRole("heading", {
                name: "Create New Project",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByPlaceholderText("Enter project name")
        ).toBeInTheDocument();
    });

    // 10. Close create project modal
    test("should close Create Project modal when Cancel is clicked", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        await user.click(
            screen.getByRole("button", { name: /Create Project/i })
        );

        await user.click(
            screen.getByRole("button", { name: "Cancel" })
        );

        expect(
            screen.queryByRole("heading", {
                name: "Create New Project",
            })
        ).not.toBeInTheDocument();
    });

    // 11. Validate project name
    test("should display validation error when project name is empty", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        await user.click(
            screen.getByRole("button", { name: /Create Project/i })
        );

        const form = screen
            .getByRole("heading", { name: "Create New Project" })
            .closest(".project-modal")
            .querySelector("form");

        fireEvent.submit(form);

        expect(
            await screen.findByText(
                "Please enter the project name."
            )
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // 12. Validate reviewer selection
    test("should display validation error when Reviewer is not selected", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        await user.click(
            screen.getByRole("button", { name: /Create Project/i })
        );

        await user.type(
            screen.getByPlaceholderText("Enter project name"),
            "New ECRMS Project"
        );

        const form = screen
            .getByRole("heading", { name: "Create New Project" })
            .closest(".project-modal")
            .querySelector("form");

        fireEvent.submit(form);

        expect(
            await screen.findByText("Please select a Reviewer.")
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // 13. Show active users by role
    test("should display only active users in project assignment options", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        await user.click(
            screen.getByRole("button", { name: /Create Project/i })
        );

        expect(
            screen.getByRole("option", { name: "Reviewer User" })
        ).toBeInTheDocument();

        expect(
            screen.getByRole("option", { name: "Approver User" })
        ).toBeInTheDocument();

        expect(
            screen.getByRole("option", { name: "Release Manager" })
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Inactive Developer")
        ).not.toBeInTheDocument();
    });

    // 14. Select and deselect developers
    test("should select and deselect developers", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        await user.click(
            screen.getByRole("button", { name: /Create Project/i })
        );

        const developerCheckboxes = screen.getAllByRole("checkbox");

        expect(developerCheckboxes).toHaveLength(2);

        await user.click(developerCheckboxes[0]);

        expect(developerCheckboxes[0]).toBeChecked();

        await user.click(developerCheckboxes[0]);

        expect(developerCheckboxes[0]).not.toBeChecked();
    });

    // 15. Create project successfully
    test("should create a new project successfully", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        await user.click(
            screen.getByRole("button", { name: /Create Project/i })
        );

        await user.type(
            screen.getByPlaceholderText("Enter project name"),
            "New ECRMS Project"
        );

        await user.selectOptions(
            document.querySelector('select[name="reviewer_id"]'),
            "3"
        );

        await user.selectOptions(
            document.querySelector('select[name="approver_id"]'),
            "4"
        );

        await user.selectOptions(
            document.querySelector('select[name="release_manager_id"]'),
            "5"
        );

        await user.click(screen.getAllByRole("checkbox")[0]);

        const form = screen
            .getByRole("heading", { name: "Create New Project" })
            .closest(".project-modal")
            .querySelector("form");

        fireEvent.submit(form);

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith("/projects/", {
                name: "New ECRMS Project",
                reviewer_id: "3",
                approver_id: "4",
                release_manager_id: "5",
                developer_ids: ["2"],
            });
        });

        expect(
            await screen.findByText("Project created successfully!")
        ).toBeInTheDocument();
    });

    // 16. View project details
    test("should display project details successfully", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const projectCard = screen
            .getByText("ECRMS Development")
            .closest(".project-card");

        await user.click(
            within(projectCard).getByRole("button", {
                name: /View Details/i,
            })
        );

        await waitFor(() => {
            expect(api.get).toHaveBeenCalledWith("/projects/1");
        });

        expect(
            await screen.findByText("Assigned Team")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Reviewer User")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Approver User")
        ).toBeInTheDocument();

        // FIX: Select the Release Manager's name inside the <p> element.
        const detailsModal = document.querySelector(
            ".project-details-modal"
        );

        expect(
            within(detailsModal).getByText("Release Manager", {
                selector: "p",
            })
        ).toBeInTheDocument();

        expect(
            screen.getByText("Developer User")
        ).toBeInTheDocument();
    });

    // 17. Open update project modal
    test("should open Update Project modal and load project details", async () => {
        const user = userEvent.setup();

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const projectCard = screen
            .getByText("ECRMS Development")
            .closest(".project-card");

        await user.click(
            within(projectCard).getByRole("button", {
                name: "Update",
            })
        );

        expect(
            await screen.findByRole("heading", {
                name: "Update Project",
            })
        ).toBeInTheDocument();

        await waitFor(() => {
            expect(api.get).toHaveBeenCalledWith("/projects/1");
        });

        expect(
            screen.getByPlaceholderText("Enter project name")
        ).toHaveValue("ECRMS Development");
    });

    // 18. Update project successfully
    test("should update project successfully", async () => {
        const user = userEvent.setup();

        const alertSpy = vi
            .spyOn(window, "alert")
            .mockImplementation(() => {});

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const projectCard = screen
            .getByText("ECRMS Development")
            .closest(".project-card");

        await user.click(
            within(projectCard).getByRole("button", {
                name: "Update",
            })
        );

        const projectNameInput = await screen.findByDisplayValue(
            "ECRMS Development"
        );

        await waitFor(() => {
            expect(projectNameInput).not.toBeDisabled();
        });

        await user.clear(projectNameInput);

        await user.type(
            projectNameInput,
            "Updated ECRMS Project"
        );

        const form = screen
            .getByRole("heading", { name: "Update Project" })
            .closest(".project-modal")
            .querySelector("form");

        fireEvent.submit(form);

        await waitFor(() => {
            expect(api.put).toHaveBeenCalledWith(
                "/projects/1",
                expect.objectContaining({
                    name: "Updated ECRMS Project",
                    reviewer_id: "3",
                    approver_id: "4",
                    release_manager_id: "5",
                    developer_ids: ["2"],
                })
            );
        });

        await waitFor(() => {
            expect(alertSpy).toHaveBeenCalledWith(
                "Project updated successfully."
            );
        });

        alertSpy.mockRestore();
    });

    // 19. Deactivate project
    test("should deactivate project successfully", async () => {
        const user = userEvent.setup();

        const confirmSpy = vi
            .spyOn(window, "confirm")
            .mockReturnValue(true);

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const projectCard = screen
            .getByText("ECRMS Development")
            .closest(".project-card");

        await user.click(
            within(projectCard).getByRole("button", {
                name: "Deactivate",
            })
        );

        await waitFor(() => {
            expect(api.patch).toHaveBeenCalledWith(
                "/projects/1/status",
                null,
                {
                    params: {
                        is_active: false,
                    },
                }
            );
        });

        expect(confirmSpy).toHaveBeenCalled();

        confirmSpy.mockRestore();
    });

    // 20. Cancel project status change
    test("should not change project status when confirmation is cancelled", async () => {
        const user = userEvent.setup();

        const confirmSpy = vi
            .spyOn(window, "confirm")
            .mockReturnValue(false);

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const projectCard = screen
            .getByText("ECRMS Development")
            .closest(".project-card");

        await user.click(
            within(projectCard).getByRole("button", {
                name: "Deactivate",
            })
        );

        expect(confirmSpy).toHaveBeenCalled();

        expect(api.patch).not.toHaveBeenCalled();

        confirmSpy.mockRestore();
    });

    // 21. Delete project
    test("should delete project successfully", async () => {
        const user = userEvent.setup();

        const confirmSpy = vi
            .spyOn(window, "confirm")
            .mockReturnValue(true);

        const alertSpy = vi
            .spyOn(window, "alert")
            .mockImplementation(() => {});

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const projectCard = screen
            .getByText("ECRMS Development")
            .closest(".project-card");

        await user.click(
            within(projectCard).getByRole("button", {
                name: "Delete",
            })
        );

        await waitFor(() => {
            expect(api.delete).toHaveBeenCalledWith("/projects/1");
        });

        await waitFor(() => {
            expect(
                screen.queryByText("ECRMS Development")
            ).not.toBeInTheDocument();
        });

        expect(alertSpy).toHaveBeenCalledWith(
            "Project deleted successfully."
        );

        confirmSpy.mockRestore();
        alertSpy.mockRestore();
    });

    // 22. Cancel project deletion
    test("should not delete project when confirmation is cancelled", async () => {
        const user = userEvent.setup();

        const confirmSpy = vi
            .spyOn(window, "confirm")
            .mockReturnValue(false);

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const projectCard = screen
            .getByText("ECRMS Development")
            .closest(".project-card");

        await user.click(
            within(projectCard).getByRole("button", {
                name: "Delete",
            })
        );

        expect(confirmSpy).toHaveBeenCalled();

        expect(api.delete).not.toHaveBeenCalled();

        confirmSpy.mockRestore();
    });

    // 23. Display delete API error
    test("should display error when project deletion fails", async () => {
        const user = userEvent.setup();

        const confirmSpy = vi
            .spyOn(window, "confirm")
            .mockReturnValue(true);

        const alertSpy = vi
            .spyOn(window, "alert")
            .mockImplementation(() => {});

        api.delete.mockRejectedValue({
            response: {
                status: 409,
                data: {},
            },
        });

        render(<ProjectManagement />);

        await screen.findByText("ECRMS Development");

        const projectCard = screen
            .getByText("ECRMS Development")
            .closest(".project-card");

        await user.click(
            within(projectCard).getByRole("button", {
                name: "Delete",
            })
        );

        await waitFor(() => {
            expect(alertSpy).toHaveBeenCalledWith(
                "This project has linked change requests or deployments and cannot be deleted."
            );
        });

        confirmSpy.mockRestore();
        alertSpy.mockRestore();
    });
});
