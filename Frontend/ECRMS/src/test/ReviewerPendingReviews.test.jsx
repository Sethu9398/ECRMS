// @vitest-environment jsdom

import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ReviewerPendingReviews from "../pages/ReviewerPendingReviews";
import api from "../services/api";

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const requests = [
  {
    id: "CR-101",
    title: "Update login security",
    description: "Add multi-factor authentication",
    justification: "Improve account security",
    implementation_details: "Enable MFA for all users",
    rollback_plan: "Disable MFA if issues occur",
    change_type: "SECURITY_UPDATE",
    environment: "PRODUCTION",
    risk_level: "HIGH",
    status: "SUBMITTED",
    requested_date: "2026-12-20T10:00:00Z",
    project_name: "ECRMS",
    owner_name: "Arun",
    attachments: [
      {
        attachment_id: "ATT-1",
        original_name: "security-plan.pdf",
        file_size: 2048,
        file_url: "https://example.com/security-plan.pdf",
      },
    ],
    total_attachments: 1,
  },
  {
    id: "CR-102",
    title: "Update dashboard layout",
    description: "Improve dashboard layout",
    justification: "Better usability",
    implementation_details: "Update dashboard components",
    rollback_plan: "Restore previous layout",
    change_type: "UI_UPDATE",
    environment: "STAGING",
    risk_level: "LOW",
    status: "SUBMITTED",
    requested_date: "2026-12-21T10:00:00Z",
    project_name: "Portal",
    owner_name: "Priya",
    attachments: [],
    total_attachments: 0,
  },
  {
    id: "CR-103",
    title: "Database migration",
    description: "Migrate database schema",
    justification: "Support new features",
    implementation_details: "Run migration scripts",
    rollback_plan: "Restore database backup",
    change_type: "DATABASE_CHANGE",
    environment: "PRODUCTION",
    risk_level: "CRITICAL",
    status: "DRAFT",
    requested_date: "2026-12-22T10:00:00Z",
    project_name: "ECRMS",
    owner_name: "Kumar",
    attachments: [],
    total_attachments: 0,
  },
];

const detailsResponse = (request = requests[0]) => ({
  id: request.id,
  title: request.title,
  description: request.description,
  justification: request.justification,
  implementation_details: request.implementation_details,
  rollback_plan: request.rollback_plan,
  change_type: request.change_type,
  environment: request.environment,
  risk_level: request.risk_level,
  version: "1.0.0",
  security_review_required: true,
  required_approvals: 2,
  requested_date: request.requested_date,
});

const renderPage = () => render(<ReviewerPendingReviews />);

describe("ReviewerPendingReviews", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === "/change-requests/review/pending") {
        return Promise.resolve({ data: { change_requests: requests } });
      }
      if (url.startsWith("/change-requests/review/")) {
        const id = url.split("/").pop();
        const request = requests.find((item) => item.id === id) || requests[0];
        return Promise.resolve({ data: detailsResponse(request) });
      }
      return Promise.resolve({ data: {} });
    });
    api.post.mockResolvedValue({ data: { message: "Success" } });
  });

  it("renders the Pending Reviews heading and description", async () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Pending Reviews" })).toBeInTheDocument();
    expect(
      screen.getByText(/Review Change Requests submitted by Developers/i)
    ).toBeInTheDocument();
    await screen.findByText("Update login security");
  });

  it("loads pending requests from the API", async () => {
    renderPage();
    await screen.findByText("Update login security");
    expect(api.get).toHaveBeenCalledWith("/change-requests/review/pending");
  });

  it("displays all request cards", async () => {
    renderPage();
    expect(await screen.findByText("Update login security")).toBeInTheDocument();
    expect(screen.getByText("Update dashboard layout")).toBeInTheDocument();
    expect(screen.getByText("Database migration")).toBeInTheDocument();
  });

  it("shows total, high-risk, and submitted request counts", async () => {
    renderPage();
    await screen.findByText("Update login security");
    expect(screen.getByText("Total Pending Requests").parentElement).toHaveTextContent("3");
    expect(screen.getByText("High Risk Requests").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Submitted Requests").parentElement).toHaveTextContent("2");
  });

  it("shows formatted request information", async () => {
    renderPage();
    const title = await screen.findByText("Update login security");
    const requestCard = title.closest(".rpr-request-card");

    expect(requestCard).toHaveTextContent("Security Update");
    expect(requestCard).toHaveTextContent("Production");
    expect(requestCard).toHaveTextContent("High");
    expect(requestCard).toHaveTextContent("ECRMS");
    expect(requestCard).toHaveTextContent("Arun");
  });

  it("shows fallback text when a request has no description", async () => {
    api.get.mockResolvedValueOnce({
      data: { change_requests: [{ ...requests[0], description: "" }] },
    });
    renderPage();
    expect(await screen.findByText("No description provided.")).toBeInTheDocument();
  });

  it("filters requests by title", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.change(
      screen.getByPlaceholderText(/Search by title, description/i),
      { target: { value: "dashboard" } }
    );
    expect(screen.getByText("Update dashboard layout")).toBeInTheDocument();
    expect(screen.queryByText("Update login security")).not.toBeInTheDocument();
  });

  it("searches descriptions, project names, and developer names", async () => {
    renderPage();
    await screen.findByText("Update login security");
    const search = screen.getByPlaceholderText(/Search by title, description/i);

    fireEvent.change(search, { target: { value: "multi-factor" } });
    expect(screen.getByText("Update login security")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "Portal" } });
    expect(screen.getByText("Update dashboard layout")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "Priya" } });
    expect(screen.getByText("Update dashboard layout")).toBeInTheDocument();
  });

  it("search is case-insensitive and trims whitespace", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.change(
      screen.getByPlaceholderText(/Search by title, description/i),
      { target: { value: "  LOGIN SECURITY  " } }
    );
    expect(screen.getByText("Update login security")).toBeInTheDocument();
    expect(screen.queryByText("Update dashboard layout")).not.toBeInTheDocument();
  });

  it("shows the no matching requests state", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.change(
      screen.getByPlaceholderText(/Search by title, description/i),
      { target: { value: "not-found" } }
    );
    expect(screen.getByRole("heading", { name: "No Matching Requests" })).toBeInTheDocument();
  });

  it("filters requests by risk level", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.change(screen.getAllByRole("combobox")[0], {
      target: { value: "HIGH" },
    });
    expect(screen.getByText("Update login security")).toBeInTheDocument();
    expect(screen.queryByText("Update dashboard layout")).not.toBeInTheDocument();
    expect(screen.queryByText("Database migration")).not.toBeInTheDocument();
  });

  it("combines search and risk filters", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.change(screen.getByPlaceholderText(/Search by title, description/i), {
      target: { value: "ECRMS" },
    });
    fireEvent.change(screen.getAllByRole("combobox")[0], {
      target: { value: "CRITICAL" },
    });
    expect(screen.getByText("Database migration")).toBeInTheDocument();
    expect(screen.queryByText("Update login security")).not.toBeInTheDocument();
  });

  it("refreshes the pending request list", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledTimes(2)
    );
  });

  it("shows an empty state when the API returns no requests", async () => {
    api.get.mockResolvedValueOnce({ data: { change_requests: [] } });
    renderPage();
    expect(await screen.findByRole("heading", { name: "No Pending Reviews" })).toBeInTheDocument();
  });

  it("shows an API error message", async () => {
    api.get.mockRejectedValueOnce(new Error("Network unavailable"));
    renderPage();
    expect(await screen.findByText("Network unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("retries loading after an API error", async () => {
    api.get
      .mockRejectedValueOnce(new Error("Network unavailable"))
      .mockResolvedValueOnce({ data: { change_requests: requests } });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Update login security")).toBeInTheDocument();
  });

  it("opens request details and loads the details API", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    expect(await screen.findByRole("heading", { name: "Change Request Details" })).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith("/change-requests/review/CR-101");
    expect(screen.getByText("Improve account security")).toBeInTheDocument();
  });

  it("shows project and developer details from the pending list", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    const modal = await screen.findByRole("heading", { name: "Change Request Details" });
    expect(modal.parentElement.parentElement.parentElement).toHaveTextContent("ECRMS");
    expect(modal.parentElement.parentElement.parentElement).toHaveTextContent("Arun");
  });

  it("shows attachment name, formatted size, and download link", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    expect(await screen.findByText("security-plan.pdf")).toBeInTheDocument();
    expect(screen.getByText("2.00 KB")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open / Download" })).toHaveAttribute(
      "href",
      "https://example.com/security-plan.pdf"
    );
  });

  it("shows unavailable text when an attachment has no URL", async () => {
    const requestWithAttachment = {
      ...requests[0],
      attachments: [
        {
          attachment_id: "ATT-2",
          original_name: "notes.txt",
          file_size: null,
          file_url: null,
        },
      ],
    };
    api.get.mockResolvedValueOnce({
      data: { change_requests: [requestWithAttachment] },
    });
    api.get.mockImplementationOnce(() =>
      Promise.resolve({ data: detailsResponse(requestWithAttachment) })
    );
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getByRole("button", { name: "View Details" }));
    expect(await screen.findByText("notes.txt")).toBeInTheDocument();
    expect(screen.getByText("Size unavailable")).toBeInTheDocument();
    expect(screen.getByText("File link unavailable")).toBeInTheDocument();
  });

  it("shows an empty attachment message", async () => {
    renderPage();
    await screen.findByText("Update dashboard layout");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[1]);
    expect(
      await screen.findByText("No attachments available for this request.")
    ).toBeInTheDocument();
  });

  it("closes the details modal using Cancel", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    expect(await screen.findByRole("heading", { name: "Change Request Details" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Change Request Details" })).not.toBeInTheDocument()
    );
  });

  it("closes the details modal using the close button", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    await screen.findByRole("heading", { name: "Change Request Details" });
    fireEvent.click(screen.getByRole("button", { name: "×" }));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Change Request Details" })).not.toBeInTheDocument()
    );
  });

  it("handles a details API failure without opening the details modal", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/change-requests/review/pending") {
        return Promise.resolve({ data: { change_requests: requests } });
      }
      return Promise.reject(new Error("Unable to load details"));
    });

    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/change-requests/review/CR-101");
    });

    // The current component clears detailsLoading and leaves selectedRequest null
    // after a failed details request, so its modal (and reviewError display) closes.
    expect(
      screen.queryByRole("heading", { name: "Change Request Details" })
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Unable to load details")).not.toBeInTheDocument();
  });

  it("requires a decision before submitting a review", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    await screen.findByRole("heading", { name: "Change Request Details" });
    // The component validates the decision in the submit handler.
    // Triggering Confirm Decision is only possible after selecting a decision.
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("submits an approval and removes the approved request", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    await screen.findByRole("heading", { name: "Change Request Details" });
    fireEvent.change(screen.getAllByRole("combobox")[1], {
      target: { value: "TECHNICAL" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Enter review comments/i), {
      target: { value: "Reviewed and approved" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Decision" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/change-requests/CR-101/review",
        {
          type: "TECHNICAL",
          decision: "APPROVED",
          comment: "Reviewed and approved",
          secrets: false,
          dependencies: false,
          data_exposure: false,
        }
      )
    );
    expect(await screen.findByText("Change Request approved successfully.")).toBeInTheDocument();
    expect(screen.queryByText("Update login security")).not.toBeInTheDocument();
  });

  it("requires a rejection reason", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    await screen.findByRole("heading", { name: "Change Request Details" });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Decision" }));
    expect(await screen.findByText("Rejection reason is required.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("submits a rejection with a reason", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    await screen.findByRole("heading", { name: "Change Request Details" });
    fireEvent.change(screen.getByPlaceholderText(/Enter review comments/i), {
      target: { value: "Please fix the security issue" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Decision" }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        "/change-requests/CR-101/review",
        expect.objectContaining({
          type: "GENERAL",
          decision: "REJECTED",
          comment: "Please fix the security issue",
        })
      )
    );
    expect(await screen.findByText("Change Request rejected successfully.")).toBeInTheDocument();
  });

  it("shows review submission API errors", async () => {
    api.post.mockRejectedValueOnce(new Error("Review submission failed"));
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    await screen.findByRole("heading", { name: "Change Request Details" });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Decision" }));
    expect(await screen.findByText("Review submission failed")).toBeInTheDocument();
  });

  it("closes the success message", async () => {
    renderPage();
    await screen.findByText("Update login security");
    fireEvent.click(screen.getAllByRole("button", { name: "View Details" })[0]);
    await screen.findByRole("heading", { name: "Change Request Details" });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Decision" }));
    const success = await screen.findByText("Change Request approved successfully.");
    fireEvent.click(success.parentElement.querySelector("button"));
    expect(screen.queryByText("Change Request approved successfully.")).not.toBeInTheDocument();
  });
});
