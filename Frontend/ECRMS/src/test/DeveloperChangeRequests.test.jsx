import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import DeveloperChangeRequests from "../pages/DeveloperChangeRequests";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
    },
}));

vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

vi.mock("../styles/DeveloperChangeRequests.css", () => ({}));

const developer = { id: 7, roles: ["DEVELOPER"] };
const projects = [
    {
        id: 101,
        name: "ECRMS Development",
        is_active: true,
        developer_ids: [7],
    },
    {
        id: 102,
        name: "Other Developer Project",
        is_active: true,
        developer_ids: [99],
    },
    {
        id: 103,
        name: "Archived Project",
        is_active: false,
        developer_ids: [7],
    },
];

const requests = [
    {
        id: "cr-1",
        project_id: 101,
        title: "Login Feature Update",
        description: "Improve login flow",
        justification: "Improve security",
        implementation_details: "Update authentication",
        rollback_plan: "Restore previous version",
        change_type: "STANDARD",
        environment: "DEVELOPMENT",
        risk_level: "LOW",
        security_review_required: false,
        required_approvals: 1,
        status: "DRAFT",
        version: 1,
        requested_date: "2026-12-20T10:00:00Z",
        attachments: [],
    },
    {
        id: "cr-2",
        project_id: 101,
        title: "Dashboard Enhancement",
        status: "REVIEW_REJECTED",
        version: 2,
        requested_date: "2026-12-21T10:00:00Z",
        attachments: [],
    },
    {
        id: "cr-3",
        project_id: 101,
        title: "Production Deployment",
        status: "SUBMITTED",
        version: 1,
        requested_date: "2026-12-22T10:00:00Z",
        attachments: [],
    },
];

const response = (data) => ({ data });

function mockInitialApi({ projectRows = projects, requestRows = requests } = {}) {
    api.get.mockImplementation(async (url) => {
        if (url === "/projects/my-projects") return response(projectRows);
        if (url === "/change-requests/my-requests") return response(requestRows);
        if (url.endsWith("/feedback")) return response({ status: "REVIEW_REJECTED", total_reviews: 1, reviews: [] });
        if (url.endsWith("/versions")) return response({ current_version: 2, total_versions: 0, versions: [] });
        throw new Error(`Unexpected GET ${url}`);
    });
}

async function renderDeveloper(options = {}) {
    useAuth.mockReturnValue({ user: options.user ?? developer });
    mockInitialApi(options);
    render(<DeveloperChangeRequests />);
    await waitFor(() => {
        expect(screen.queryByText("Loading your Change Requests…")).not.toBeInTheDocument();
        expect(screen.queryByText("Loading assigned projects…")).not.toBeInTheDocument();
    });
}

function openCreateForm() {
    fireEvent.click(screen.getAllByRole("button", { name: /create request/i })[0]);
    expect(screen.getByRole("heading", { name: "New Change Request" })).toBeInTheDocument();
}

function fillRequiredForm() {
    fireEvent.change(screen.getByPlaceholderText("Enter a clear request title"), {
        target: { value: "New API Change" },
    });
    fireEvent.change(screen.getByPlaceholderText("Describe the requested change"), {
        target: { value: "Update the API response" },
    });
    fireEvent.change(screen.getByPlaceholderText("Why is this change required?"), {
        target: { value: "Improve reliability" },
    });
    fireEvent.change(screen.getByPlaceholderText("Explain how the change will be implemented"), {
        target: { value: "Update service implementation" },
    });
    fireEvent.change(screen.getByPlaceholderText("Explain how to roll back if the change fails"), {
        target: { value: "Revert the deployment" },
    });
}

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

beforeEach(() => {
    window.scrollTo = vi.fn();
});

describe("DeveloperChangeRequests", () => {
    it("blocks users who do not have the Developer role", () => {
        useAuth.mockReturnValue({ user: { id: 8, roles: ["REVIEWER"] } });
        render(<DeveloperChangeRequests />);

        expect(screen.getByText("This page is available to Developer role users only.")).toBeInTheDocument();
        expect(api.get).not.toHaveBeenCalled();
    });

    it("recognizes a developer role regardless of case and spacing", async () => {
        useAuth.mockReturnValue({ user: { id: 7, roles: [" developer "] } });
        mockInitialApi();
        render(<DeveloperChangeRequests />);

        expect(await screen.findByRole("heading", { name: "Change Requests" })).toBeInTheDocument();
    });

    it("loads only active projects assigned to the logged-in developer", async () => {
        await renderDeveloper();
        openCreateForm();

        const projectSelect = screen.getByLabelText(/project/i);
        expect(within(projectSelect).getByRole("option", { name: "ECRMS Development" })).toBeInTheDocument();
        expect(within(projectSelect).queryByRole("option", { name: "Other Developer Project" })).not.toBeInTheDocument();
        expect(within(projectSelect).queryByRole("option", { name: "Archived Project" })).not.toBeInTheDocument();
    });

    it("shows the request list and summary counts", async () => {
        await renderDeveloper();

        expect(screen.getByRole("heading", { name: "My Change Requests" })).toBeInTheDocument();
        expect(screen.getByText("Login Feature Update")).toBeInTheDocument();
        expect(screen.getByText("Dashboard Enhancement")).toBeInTheDocument();
        expect(screen.getByText("Production Deployment")).toBeInTheDocument();
        const summary = screen.getByText("Total Requests").closest("section");
        expect(within(summary).getByText("Total Requests").parentElement).toHaveTextContent("3");
        expect(within(summary).getByText("Draft").parentElement).toHaveTextContent("1");
        expect(within(summary).getByText("Submitted").parentElement).toHaveTextContent("1");
        expect(within(summary).getByText("Reviewer Rejected").parentElement).toHaveTextContent("1");
    });

    it("shows the empty state when there are no requests", async () => {
        await renderDeveloper({ requestRows: [] });

        expect(screen.getByRole("heading", { name: "No requests to display" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Create your first request" })).toBeInTheDocument();
    });

    it("filters requests by search text", async () => {
        await renderDeveloper();
        fireEvent.change(screen.getByPlaceholderText("Search requests…"), {
            target: { value: "dashboard" },
        });

        expect(screen.getByText("Dashboard Enhancement")).toBeInTheDocument();
        expect(screen.queryByText("Login Feature Update")).not.toBeInTheDocument();
        expect(screen.queryByText("Production Deployment")).not.toBeInTheDocument();
    });

    it("filters requests by status", async () => {
        await renderDeveloper();
        fireEvent.change(screen.getByDisplayValue("All statuses"), {
            target: { value: "REVIEW_REJECTED" },
        });

        expect(screen.getByText("Dashboard Enhancement")).toBeInTheDocument();
        expect(screen.queryByText("Login Feature Update")).not.toBeInTheDocument();
        expect(screen.queryByText("Production Deployment")).not.toBeInTheDocument();
    });

    it("shows a no-results message when search has no match", async () => {
        await renderDeveloper();
        fireEvent.change(screen.getByPlaceholderText("Search requests…"), {
            target: { value: "does-not-exist" },
        });

        expect(screen.getByText("No requests match your search or status filter.")).toBeInTheDocument();
    });

    it("opens the create form and clears fields when Clear is clicked", async () => {
        await renderDeveloper();
        openCreateForm();
        fillRequiredForm();

        fireEvent.click(screen.getByRole("button", { name: "Clear" }));
        expect(screen.getByPlaceholderText("Enter a clear request title")).toHaveValue("");
    });

    it("creates a change request with numeric required_approvals", async () => {
        await renderDeveloper();
        openCreateForm();
        fillRequiredForm();
        api.post.mockImplementation(async (url) => {
            if (url === "/change-requests/") return response({ id: "cr-new" });
            throw new Error(`Unexpected POST ${url}`);
        });

        fireEvent.click(screen.getByRole("button", { name: "Save as Draft" }));

        await waitFor(() => expect(api.post).toHaveBeenCalledWith(
            "/change-requests/",
            expect.objectContaining({
                project_id: 101,
                title: "New API Change",
                required_approvals: 1,
            }),
        ));
        expect(await screen.findByText("Change Request created successfully as a draft.")).toBeInTheDocument();
    });

    it("displays a create API error and keeps the form open", async () => {
        await renderDeveloper();
        openCreateForm();
        fillRequiredForm();
        api.post.mockRejectedValue({ response: { data: { detail: "Create failed" } } });

        fireEvent.click(screen.getByRole("button", { name: "Save as Draft" }));

        expect(await screen.findByText("Create failed")).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "New Change Request" })).toBeInTheDocument();
    });

    it("converts FastAPI validation detail arrays into readable errors", async () => {
        await renderDeveloper();
        openCreateForm();
        fillRequiredForm();
        api.post.mockRejectedValue({
            response: {
                data: {
                    detail: [
                        { loc: ["body", "title"], msg: "Field required" },
                        { loc: ["body", "description"], msg: "Too short" },
                    ],
                },
            },
        });

        fireEvent.click(screen.getByRole("button", { name: "Save as Draft" }));
        expect(await screen.findByText("title: Field required, description: Too short")).toBeInTheDocument();
    });

    it("submits a draft request and refreshes the request list", async () => {
        await renderDeveloper();
        api.post.mockResolvedValue(response({}));

        fireEvent.click(screen.getAllByTitle("Submit")[0]);

        await waitFor(() => expect(api.post).toHaveBeenCalledWith("/change-requests/cr-1/submit"));
        expect(await screen.findByText("Change Request submitted successfully.")).toBeInTheDocument();
    });

    it("opens request details and displays request fields and attachments", async () => {
        const requestRows = [{
            ...requests[0],
            attachments: [{
                attachment_id: "att-1",
                original_name: "requirements.pdf",
                file_size: 2048,
                purpose: "SUPPORTING_DOCUMENT",
                created_at: "2026-12-20T10:00:00Z",
                file_url: "https://example.com/requirements.pdf",
            }],
        }];
        await renderDeveloper({ requestRows });

        fireEvent.click(screen.getAllByTitle("Request details and attachments")[0]);

        expect(await screen.findByRole("heading", { name: "Login Feature Update" })).toBeInTheDocument();
        expect(screen.getByText("Improve login flow")).toBeInTheDocument();
        expect(screen.getByText("requirements.pdf")).toBeInTheDocument();
        expect(screen.getByTitle("Open or download file")).toHaveAttribute("href", "https://example.com/requirements.pdf");
    });

    it("shows the no-attachments message in request details", async () => {
        await renderDeveloper();
        fireEvent.click(screen.getAllByTitle("Request details and attachments")[0]);

        expect(await screen.findByText("No files attached to this request.")).toBeInTheDocument();
    });

    it("loads and displays reviewer feedback", async () => {
        api.get.mockImplementation(async (url) => {
            if (url === "/projects/my-projects") return response(projects);
            if (url === "/change-requests/my-requests") return response(requests);
            if (url.endsWith("/feedback")) return response({
                status: "REVIEW_REJECTED",
                total_reviews: 1,
                reviews: [{
                    review_id: "review-1",
                    decision: "REJECTED",
                    comment: "Please update the implementation plan.",
                    type: "TECHNICAL",
                    secrets: false,
                    dependencies: true,
                    data_exposure: false,
                    created_at: "2026-12-22T10:00:00Z",
                }],
            });
            throw new Error(`Unexpected GET ${url}`);
        });
        useAuth.mockReturnValue({ user: developer });
        render(<DeveloperChangeRequests />);
        await screen.findByText("Login Feature Update");
        fireEvent.click(screen.getAllByTitle("Reviewer feedback")[0]);

        expect(await screen.findByText("Please update the implementation plan.")).toBeInTheDocument();
        expect(screen.getByText("Type: TECHNICAL")).toBeInTheDocument();
    });

    it("loads and displays version history", async () => {
        api.get.mockImplementation(async (url) => {
            if (url === "/projects/my-projects") return response(projects);
            if (url === "/change-requests/my-requests") return response(requests);
            if (url.endsWith("/versions")) return response({
                current_version: 2,
                total_versions: 1,
                versions: [{
                    version_id: "version-1",
                    version_number: 1,
                    created_at: "2026-12-20T10:00:00Z",
                    change_reason: "Initial submission",
                }],
            });
            throw new Error(`Unexpected GET ${url}`);
        });
        useAuth.mockReturnValue({ user: developer });
        render(<DeveloperChangeRequests />);
        await screen.findByText("Login Feature Update");
        fireEvent.click(screen.getAllByTitle("Version history")[0]);

        expect(await screen.findByText("Version 1")).toBeInTheDocument();
        expect(screen.getByText("Initial submission")).toBeInTheDocument();
    });

    it("allows a rejected request to be edited and sends the update payload", async () => {
        await renderDeveloper();
        fireEvent.click(screen.getAllByTitle("Edit rejected request")[0]);

        expect(screen.getByRole("heading", { name: "Update rejected request" })).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText("Enter a clear request title"), {
            target: { value: "Updated Dashboard Request" },
        });
        fireEvent.change(screen.getByPlaceholderText("Describe the requested change"), {
            target: { value: "Updated description" },
        });
        fireEvent.change(screen.getByPlaceholderText("Why is this change required?"), {
            target: { value: "Updated justification" },
        });
        fireEvent.change(screen.getByPlaceholderText("Explain how the change will be implemented"), {
            target: { value: "Updated implementation" },
        });
        fireEvent.change(screen.getByPlaceholderText("Explain how to roll back if the change fails"), {
            target: { value: "Updated rollback plan" },
        });
        api.put.mockResolvedValue(response({}));

        fireEvent.click(screen.getByRole("button", { name: "Update Request" }));

        await waitFor(() => expect(api.put).toHaveBeenCalledWith(
            "/change-requests/cr-2/edit",
            expect.objectContaining({ title: "Updated Dashboard Request", required_approvals: 1 }),
        ));
    });

    it("shows a message when no active assigned projects are available", async () => {
        await renderDeveloper({ projectRows: [] });
        openCreateForm();

        expect(screen.getByText("No active projects are assigned to you as a Developer.")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Save as Draft" })).toBeDisabled();
    });

    it("handles project loading errors", async () => {
        api.get.mockImplementation(async (url) => {
            if (url === "/projects/my-projects") throw new Error("Projects unavailable");
            if (url === "/change-requests/my-requests") return response([]);
            throw new Error(`Unexpected GET ${url}`);
        });
        useAuth.mockReturnValue({ user: developer });
        render(<DeveloperChangeRequests />);

        expect(await screen.findByText("Projects unavailable")).toBeInTheDocument();
    });

    it("handles request loading errors", async () => {
        api.get.mockImplementation(async (url) => {
            if (url === "/projects/my-projects") return response(projects);
            if (url === "/change-requests/my-requests") throw new Error("Requests unavailable");
            throw new Error(`Unexpected GET ${url}`);
        });
        useAuth.mockReturnValue({ user: developer });
        render(<DeveloperChangeRequests />);

        expect(await screen.findByText("Requests unavailable")).toBeInTheDocument();
    });

    it("closes the details modal using its close button", async () => {
        await renderDeveloper();
        fireEvent.click(screen.getAllByTitle("Request details and attachments")[0]);
        expect(await screen.findByText("Add files to this request")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "×" }));
        await waitFor(() => expect(screen.queryByText("Add files to this request")).not.toBeInTheDocument());
    });
});
