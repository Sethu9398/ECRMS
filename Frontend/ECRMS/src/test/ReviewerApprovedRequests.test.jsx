import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import ReviewerApprovedRequests from "../pages/ReviewerApprovedRequests";
import api from "../services/api";

vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
    },
}));

const approvedRequests = [
    {
        id: "CR-101",
        title: "Login Feature Update",
        description: "Update the login authentication flow.",
        justification: "Improve account security.",
        implementation_details: "Update authentication service.",
        rollback_plan: "Restore the previous authentication version.",
        status: "APPROVED",
        change_type: "FEATURE_ENHANCEMENT",
        environment: "DEVELOPMENT",
        risk_level: "LOW",
        requested_date: "2026-12-20T10:00:00",
        project_name: "ECRMS Portal",
        owner_name: "Arun",
        version: "1.2.0",
        security_review_required: true,
        required_approvals: 2,
        total_attachments: 2,
        attachments: [
            {
                attachment_id: "ATT-1",
                original_name: "login-design.pdf",
                file_size: 2048,
                file_url: "https://example.com/login-design.pdf",
            },
            {
                attachment_id: "ATT-2",
                original_name: "requirements.docx",
                file_size: 1024,
                file_url: null,
            },
        ],
    },
    {
        id: "CR-102",
        title: "Database Migration",
        description: "Migrate the customer database.",
        justification: "Improve database performance.",
        implementation_details: "Run the migration scripts.",
        rollback_plan: "Restore the database backup.",
        status: "APPROVED",
        change_type: "DATABASE_CHANGE",
        environment: "PRODUCTION",
        risk_level: "HIGH",
        requested_date: "2026-12-21T11:30:00",
        project_name: "Customer Platform",
        owner_name: "Priya",
        version: "2.0.0",
        security_review_required: false,
        required_approvals: 3,
        total_attachments: 0,
        attachments: [],
    },
    {
        id: "CR-103",
        title: "UI Colour Correction",
        description: "Update dashboard colours.",
        justification: "Improve readability.",
        implementation_details: "Update CSS variables.",
        rollback_plan: "Restore previous theme values.",
        status: "APPROVED",
        change_type: "UI_CHANGE",
        environment: "TESTING",
        risk_level: "MEDIUM",
        requested_date: "2026-12-22T09:00:00",
        project_name: "ECRMS Portal",
        owner_name: "Kumar",
        version: "1.1.0",
        security_review_required: false,
        required_approvals: 1,
        total_attachments: 0,
        attachments: [],
    },
];

const detailsResponse = {
    id: "CR-101",
    title: "Login Feature Update",
    description: "Update the login authentication flow.",
    justification: "Improve account security.",
    implementation_details: "Update authentication service.",
    rollback_plan: "Restore the previous authentication version.",
    status: "APPROVED",
    change_type: "FEATURE_ENHANCEMENT",
    environment: "DEVELOPMENT",
    risk_level: "LOW",
    requested_date: "2026-12-20T10:00:00",
    version: "1.2.0",
    security_review_required: true,
    required_approvals: 2,
};

const configureApi = (requests = approvedRequests) => {
    api.get.mockImplementation((url) => {
        if (url === "/change-requests/review/approved") {
            return Promise.resolve({
                data: { change_requests: requests },
            });
        }

        if (url === "/change-requests/review/CR-101") {
            return Promise.resolve({ data: detailsResponse });
        }

        return Promise.resolve({ data: {} });
    });
};

const renderPage = async (requests = approvedRequests) => {
    configureApi(requests);
    render(<ReviewerApprovedRequests />);

    await screen.findByRole("heading", { name: "Approved Requests" });
    await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/review/approved"
        );
    });
};

describe("ReviewerApprovedRequests Component", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        configureApi();
    });

    it("renders the approved requests heading and description", async () => {
        await renderPage();

        expect(
            screen.getByText(
                "View Change Requests approved by the reviewer for assigned projects."
            )
        ).toBeInTheDocument();
    });

    it("loads approved requests from the API", async () => {
        await renderPage();

        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/review/approved"
        );
        expect(screen.getByText("Login Feature Update")).toBeInTheDocument();
        expect(screen.getByText("Database Migration")).toBeInTheDocument();
        expect(screen.getByText("UI Colour Correction")).toBeInTheDocument();
    });

    it("displays the total approved request count", async () => {
        await renderPage();

        expect(screen.getByText("Total Approved Requests")).toBeInTheDocument();
        const summary = screen.getByText("Total Approved Requests").parentElement;
        expect(summary).toHaveTextContent("3");
    });

    it("displays request information in each card", async () => {
        await renderPage();

        const card = screen.getByText("Login Feature Update").closest(
            ".rpr-request-card"
        );

        expect(card).toHaveTextContent("CR-101");
        expect(card).toHaveTextContent("Update the login authentication flow.");
        expect(card).toHaveTextContent("ECRMS Portal");
        expect(card).toHaveTextContent("Arun");
        expect(card).toHaveTextContent("Feature Enhancement");
        expect(card).toHaveTextContent("Development");
        expect(card).toHaveTextContent("Low");
    });

    it("shows the empty state when the API returns no approved requests", async () => {
        await renderPage([]);

        expect(
            screen.getByRole("heading", { name: "No Approved Requests" })
        ).toBeInTheDocument();
        expect(
            screen.getByText(
                "There are currently no approved Change Requests in your assigned projects."
            )
        ).toBeInTheDocument();
    });

    it("shows the empty state when the API response has no change_requests array", async () => {
        api.get.mockResolvedValueOnce({ data: {} });

        render(<ReviewerApprovedRequests />);

        expect(
            await screen.findByRole("heading", { name: "No Approved Requests" })
        ).toBeInTheDocument();
        expect(screen.getByText("Total Approved Requests").parentElement)
            .toHaveTextContent("0");
    });

    it("filters requests by title using the search field", async () => {
        await renderPage();

        fireEvent.change(
            screen.getByPlaceholderText(
                "Search by title, project, developer..."
            ),
            { target: { value: "database" } }
        );

        expect(screen.getByText("Database Migration")).toBeInTheDocument();
        expect(screen.queryByText("Login Feature Update")).not.toBeInTheDocument();
        expect(screen.queryByText("UI Colour Correction")).not.toBeInTheDocument();
        expect(screen.getByText("1 request(s)")).toBeInTheDocument();
    });

    it("filters requests by project name", async () => {
        await renderPage();

        fireEvent.change(
            screen.getByPlaceholderText(
                "Search by title, project, developer..."
            ),
            { target: { value: "Customer Platform" } }
        );

        expect(screen.getByText("Database Migration")).toBeInTheDocument();
        expect(screen.queryByText("Login Feature Update")).not.toBeInTheDocument();
    });

    it("filters requests by owner name", async () => {
        await renderPage();

        fireEvent.change(
            screen.getByPlaceholderText(
                "Search by title, project, developer..."
            ),
            { target: { value: "priya" } }
        );

        expect(screen.getByText("Database Migration")).toBeInTheDocument();
        expect(screen.queryByText("Login Feature Update")).not.toBeInTheDocument();
    });

    it("searches without case sensitivity and ignores surrounding spaces", async () => {
        await renderPage();

        fireEvent.change(
            screen.getByPlaceholderText(
                "Search by title, project, developer..."
            ),
            { target: { value: "  LOGIN FEATURE  " } }
        );

        expect(screen.getByText("Login Feature Update")).toBeInTheDocument();
        expect(screen.queryByText("Database Migration")).not.toBeInTheDocument();
    });

    it("shows no matching requests when the search has no results", async () => {
        await renderPage();

        fireEvent.change(
            screen.getByPlaceholderText(
                "Search by title, project, developer..."
            ),
            { target: { value: "not-existing-request" } }
        );

        expect(
            screen.getByRole("heading", { name: "No Matching Requests" })
        ).toBeInTheDocument();
        expect(
            screen.getByText("Try changing your search or risk filter.")
        ).toBeInTheDocument();
    });

    it("filters requests by risk level", async () => {
        await renderPage();

        fireEvent.change(screen.getByRole("combobox"), {
            target: { value: "HIGH" },
        });

        expect(screen.getByText("Database Migration")).toBeInTheDocument();
        expect(screen.queryByText("Login Feature Update")).not.toBeInTheDocument();
        expect(screen.queryByText("UI Colour Correction")).not.toBeInTheDocument();
        expect(screen.getByText("1 request(s)")).toBeInTheDocument();
    });

    it("combines search and risk filters", async () => {
        await renderPage();

        fireEvent.change(
            screen.getByPlaceholderText(
                "Search by title, project, developer..."
            ),
            { target: { value: "database" } }
        );
        fireEvent.change(screen.getByRole("combobox"), {
            target: { value: "HIGH" },
        });

        expect(screen.getByText("Database Migration")).toBeInTheDocument();
        expect(screen.getByText("1 request(s)")).toBeInTheDocument();
    });

    it("refreshes approved requests when Refresh is clicked", async () => {
        await renderPage();

        fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));

        await waitFor(() => {
            expect(api.get).toHaveBeenCalledTimes(2);
        });
    });

    it("shows an API error when approved requests cannot be loaded", async () => {
        api.get.mockRejectedValueOnce({
            response: { data: { detail: "Unable to fetch approved requests." } },
        });

        render(<ReviewerApprovedRequests />);

        expect(
            await screen.findByText("Unable to fetch approved requests.")
        ).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Try Again" })
        ).toBeInTheDocument();
    });

    it("retries loading approved requests after an API error", async () => {
        api.get
            .mockRejectedValueOnce({
                response: { data: { detail: "Temporary API error" } },
            })
            .mockResolvedValueOnce({
                data: { change_requests: approvedRequests },
            });

        render(<ReviewerApprovedRequests />);

        expect(await screen.findByText("Temporary API error")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Try Again" }));

        expect(
            await screen.findByText("Login Feature Update")
        ).toBeInTheDocument();
    });

    it("opens the approved request details modal", async () => {
        await renderPage();

        const card = screen.getByText("Login Feature Update").closest(
            ".rpr-request-card"
        );

        fireEvent.click(
            within(card).getByRole("button", { name: "View Details" })
        );

        expect(
            await screen.findByRole("heading", {
                name: "Approved Request Details",
            })
        ).toBeInTheDocument();
        expect(screen.getByText("Improve account security.")).toBeInTheDocument();
        expect(
            screen.getByText("Update authentication service.")
        ).toBeInTheDocument();
        expect(
            screen.getByText("Restore the previous authentication version.")
        ).toBeInTheDocument();
        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/review/CR-101"
        );
    });

    it("displays project and owner details from the approved list in the modal", async () => {
        await renderPage();

        const card = screen.getByText("Login Feature Update").closest(
            ".rpr-request-card"
        );
        fireEvent.click(
            within(card).getByRole("button", { name: "View Details" })
        );

        const modal = await screen.findByRole("heading", {
            name: "Approved Request Details",
        });

        expect(modal.closest(".rpr-modal")).toHaveTextContent("ECRMS Portal");
        expect(modal.closest(".rpr-modal")).toHaveTextContent("Arun");
    });

    it("displays attachments and their formatted file sizes in the details modal", async () => {
        await renderPage();

        const card = screen.getByText("Login Feature Update").closest(
            ".rpr-request-card"
        );
        fireEvent.click(
            within(card).getByRole("button", { name: "View Details" })
        );

        const modal = await screen.findByRole("heading", {
            name: "Approved Request Details",
        });

        expect(modal.closest(".rpr-modal")).toHaveTextContent("Attachments (2)");
        expect(screen.getByText("login-design.pdf")).toBeInTheDocument();
        expect(screen.getByText("2.00 KB")).toBeInTheDocument();
        expect(screen.getByText("requirements.docx")).toBeInTheDocument();
        expect(screen.getByText("1.00 KB")).toBeInTheDocument();
        expect(
            screen.getByRole("link", { name: "Open / Download" })
        ).toHaveAttribute("href", "https://example.com/login-design.pdf");
        expect(screen.getByText("File URL unavailable")).toBeInTheDocument();
    });

    it("shows an empty attachment message when a request has no attachments", async () => {
        await renderPage();

        const card = screen.getByText("Database Migration").closest(
            ".rpr-request-card"
        );
        fireEvent.click(
            within(card).getByRole("button", { name: "View Details" })
        );

        expect(
            await screen.findByText("No attachments available for this request.")
        ).toBeInTheDocument();
        expect(screen.getByText("Attachments (0)")).toBeInTheDocument();
    });

    it("closes the details modal using the Close button", async () => {
        await renderPage();

        const card = screen.getByText("Login Feature Update").closest(
            ".rpr-request-card"
        );
        fireEvent.click(
            within(card).getByRole("button", { name: "View Details" })
        );

        expect(
            await screen.findByRole("heading", {
                name: "Approved Request Details",
            })
        ).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Close" }));

        await waitFor(() => {
            expect(
                screen.queryByRole("heading", {
                    name: "Approved Request Details",
                })
            ).not.toBeInTheDocument();
        });
    });

    it("closes the details modal using the close icon button", async () => {
        await renderPage();

        const card = screen.getByText("Login Feature Update").closest(
            ".rpr-request-card"
        );
        fireEvent.click(
            within(card).getByRole("button", { name: "View Details" })
        );

        await screen.findByRole("heading", {
            name: "Approved Request Details",
        });

        fireEvent.click(screen.getByRole("button", { name: "×" }));

        await waitFor(() => {
            expect(
                screen.queryByRole("heading", {
                    name: "Approved Request Details",
                })
            ).not.toBeInTheDocument();
        });
    });

    it("shows an error when request details cannot be loaded", async () => {
        configureApi();
        api.get.mockImplementation((url) => {
            if (url === "/change-requests/review/approved") {
                return Promise.resolve({
                    data: { change_requests: approvedRequests },
                });
            }
            if (url === "/change-requests/review/CR-101") {
                return Promise.reject({
                    response: {
                        data: { detail: "Unable to load request details." },
                    },
                });
            }
            return Promise.resolve({ data: {} });
        });

        render(<ReviewerApprovedRequests />);

        const card = await screen.findByText("Login Feature Update");
        fireEvent.click(
            within(card.closest(".rpr-request-card")).getByRole("button", {
                name: "View Details",
            })
        );

        expect(
            await screen.findByText("Unable to load request details.")
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("heading", {
                name: "Approved Request Details",
            })
        ).not.toBeInTheDocument();
    });

    it("shows fallback text for missing descriptions and missing request fields", async () => {
        const minimalRequest = [
            {
                id: "CR-104",
                title: "Minimal Request",
                status: "APPROVED",
            },
        ];

        await renderPage(minimalRequest);

        const card = screen.getByText("Minimal Request").closest(
            ".rpr-request-card"
        );

        expect(card).toHaveTextContent("No description provided.");
        expect(card).toHaveTextContent("Project");
        expect(card).toHaveTextContent("Created By");
        expect(card).toHaveTextContent("—");
    });
});
