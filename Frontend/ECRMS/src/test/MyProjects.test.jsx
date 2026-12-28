import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import MyProjects from "../pages/MyProjects";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

vi.mock("../services/api", () => ({
    default: { get: vi.fn() },
}));

vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

const mockUser = {
    id: "user-1",
    name: "Test Developer",
    roles: ["DEVELOPER", "REVIEWER"],
};

const mockProjects = [
    {
        id: "project-101",
        name: "ECRMS Development",
        is_active: true,
        developer_ids: ["user-1", "user-2"],
        developer_names: ["Test Developer", "John"],
        reviewer_id: "user-1",
        reviewer_name: "Test Reviewer",
        approver_id: "user-3",
        approver_name: "Test Approver",
        release_manager_id: "user-4",
        release_manager_name: "Test Release Manager",
        user_name: "Test Developer",
    },
    {
        id: "project-102",
        name: "Website Development",
        is_active: false,
        developer_ids: ["user-2"],
        developer_names: ["John"],
        reviewer_id: "user-5",
        reviewer_name: "Another Reviewer",
        approver_id: "user-6",
        approver_name: "Another Approver",
        release_manager_id: "user-7",
        release_manager_name: "Another Manager",
        user_name: "Test Developer",
    },
];

const renderMyProjects = async () => {
    render(<MyProjects />);
    await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith("/projects/my-projects");
    });
};

describe("MyProjects Component", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useAuth.mockReturnValue({ user: mockUser });
        api.get.mockResolvedValue({ data: mockProjects });
    });

    it("renders the My Projects heading", async () => {
        await renderMyProjects();
        expect(screen.getByRole("heading", { name: "My Projects" })).toBeInTheDocument();
    });

    it("displays the project information", async () => {
        await renderMyProjects();
        expect(screen.getByText("ECRMS Development")).toBeInTheDocument();
        expect(screen.getByText("Website Development")).toBeInTheDocument();
    });

    it("displays the project summary counts", async () => {
        await renderMyProjects();
        expect(screen.getByText("Total Projects").parentElement).toHaveTextContent("2");
        expect(screen.getByText("Active Projects").parentElement).toHaveTextContent("1");
        expect(screen.getByText("Inactive Projects").parentElement).toHaveTextContent("1");
    });

    it("displays the assigned developer and reviewer roles", async () => {
        await renderMyProjects();
        const projectCard = screen.getByRole("heading", { name: "ECRMS Development" }).closest("article");
        expect(within(projectCard).getByText("Developer")).toBeInTheDocument();
        expect(within(projectCard).getByText("Reviewer")).toBeInTheDocument();
    });

    it("filters projects using the search input", async () => {
        await renderMyProjects();
        fireEvent.change(screen.getByPlaceholderText("Search by project name, ID or assigned role..."), {
            target: { value: "ECRMS" },
        });
        expect(screen.getByText("ECRMS Development")).toBeInTheDocument();
        expect(screen.queryByText("Website Development")).not.toBeInTheDocument();
    });

    it("filters active projects", async () => {
        await renderMyProjects();
        fireEvent.change(screen.getByRole("combobox", { name: "Filter projects by status" }), {
            target: { value: "ACTIVE" },
        });
        expect(screen.getByText("ECRMS Development")).toBeInTheDocument();
        expect(screen.queryByText("Website Development")).not.toBeInTheDocument();
    });

    it("filters inactive projects", async () => {
        await renderMyProjects();
        fireEvent.change(screen.getByRole("combobox", { name: "Filter projects by status" }), {
            target: { value: "INACTIVE" },
        });
        expect(screen.getByText("Website Development")).toBeInTheDocument();
        expect(screen.queryByText("ECRMS Development")).not.toBeInTheDocument();
    });

    it("opens project details modal", async () => {
        await renderMyProjects();
        const projectCard = screen.getByRole("heading", { name: "ECRMS Development" }).closest("article");
        fireEvent.click(within(projectCard).getByRole("button", { name: /View Details/i }));
        const dialog = screen.getByRole("dialog");
        expect(dialog).toBeInTheDocument();
        expect(within(dialog).getByRole("heading", { name: "ECRMS Development" })).toBeInTheDocument();
        expect(within(dialog).getByText("Test Reviewer")).toBeInTheDocument();
        expect(within(dialog).getByText("Test Approver")).toBeInTheDocument();
        expect(within(dialog).getByText("Test Release Manager")).toBeInTheDocument();
    });

    it("closes the project details modal", async () => {
        await renderMyProjects();
        const projectCard = screen.getByRole("heading", { name: "ECRMS Development" }).closest("article");
        fireEvent.click(within(projectCard).getByRole("button", { name: /View Details/i }));
        const dialog = screen.getByRole("dialog");
        expect(dialog).toBeInTheDocument();

        // The modal has two buttons named "Close"; select the footer button by its visible text.
        fireEvent.click(within(dialog).getByText("Close", { selector: "button" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("shows the empty message when no projects are assigned", async () => {
        api.get.mockResolvedValue({ data: [] });
        await renderMyProjects();
        expect(screen.getByText("No projects assigned yet")).toBeInTheDocument();
        expect(screen.getByText("Projects assigned to you will appear here.")).toBeInTheDocument();
    });

    it("shows an error message when project loading fails", async () => {
        api.get.mockRejectedValue({ response: { data: { detail: "Server error" } } });
        render(<MyProjects />);
        expect(await screen.findByText("Unable to load projects")).toBeInTheDocument();
        expect(screen.getByText("Server error")).toBeInTheDocument();
    });

    it("retries loading projects when Try Again is clicked", async () => {
        api.get
            .mockRejectedValueOnce(new Error("Network error"))
            .mockResolvedValueOnce({ data: mockProjects });
        render(<MyProjects />);
        fireEvent.click(await screen.findByRole("button", { name: "Try Again" }));
        expect(await screen.findByText("ECRMS Development")).toBeInTheDocument();
        expect(api.get).toHaveBeenCalledTimes(2);
    });

    it("refreshes the project list when Refresh is clicked", async () => {
        await renderMyProjects();
        fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
        await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    });

    it("shows access denied message for Admin users", async () => {
        useAuth.mockReturnValue({ user: { id: "admin-1", name: "Admin", roles: ["ADMIN"] } });
        await renderMyProjects();
        expect(screen.getByText("Page not available")).toBeInTheDocument();
        expect(screen.getByText("My Projects is available to non-Admin project roles.")).toBeInTheDocument();
    });

    it("shows no matching projects when search has no results", async () => {
        await renderMyProjects();
        fireEvent.change(screen.getByPlaceholderText("Search by project name, ID or assigned role..."), {
            target: { value: "Unknown Project" },
        });
        expect(screen.getByText("No matching projects")).toBeInTheDocument();
    });

    it("clears search using the Clear search button", async () => {
        await renderMyProjects();
        const searchInput = screen.getByPlaceholderText("Search by project name, ID or assigned role...");
        fireEvent.change(searchInput, { target: { value: "ECRMS" } });
        fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
        expect(searchInput).toHaveValue("");
        expect(screen.getByText("Website Development")).toBeInTheDocument();
    });

    it("displays the developer count in project cards", async () => {
        await renderMyProjects();
        const projectCard = screen.getByRole("heading", { name: "ECRMS Development" }).closest("article");
        expect(within(projectCard).getByText("2 Developers")).toBeInTheDocument();
    });
});
