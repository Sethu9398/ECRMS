import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import ReleaseManagerDeployment from "../pages/ReleaseManagerDeployment";
import api from "../services/api";

vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
    },
}));

const pendingRequest = {
    id: "CR-101",
    title: "Login Feature Update",
    description: "Update the login functionality",
    project_id: "P-101",
    version: 2,
    risk_level: "HIGH",
    environment: "DEVELOPMENT",
};

const scheduledDeployment = {
    id: "DEP-201",
    status: "SCHEDULED",
    environment: "DEVELOPMENT",
    start_at: "2099-12-20T10:00:00",
    notes: "Scheduled deployment notes",
};

const inProgressDeployment = {
    id: "DEP-202",
    status: "IN_PROGRESS",
    environment: "TESTING",
    start_at: "2099-12-21T10:00:00",
    notes: "Deployment in progress",
};

const completedDeployment = {
    id: "DEP-203",
    status: "COMPLETED",
    environment: "PRODUCTION",
    start_at: "2099-12-22T10:00:00",
    end_at: "2099-12-22T11:00:00",
    notes: "Completed deployment",
};

function configureApi({
    requests = [pendingRequest],
    deploymentsByRequest = {},
} = {}) {
    api.get.mockImplementation(async (url) => {
        if (url === "/change-requests/deployment/pending") {
            return { data: { change_requests: requests } };
        }

        const match = url.match(/^\/change-requests\/(.+)\/deployments$/);
        if (match) {
            return {
                data: {
                    deployments: deploymentsByRequest[match[1]] || [],
                },
            };
        }

        if (url.endsWith("/logs")) {
            return {
                data: {
                    logs: [
                        {
                            id: "LOG-1",
                            step: "Build",
                            message: "Build completed successfully",
                            created_at: "2099-12-20T10:00:00",
                        },
                    ],
                },
            };
        }

        throw new Error(`Unexpected GET request: ${url}`);
    });

    api.post.mockResolvedValue({ data: { message: "Success" } });
}

async function renderPage() {
    render(<ReleaseManagerDeployment />);
    await screen.findByRole("heading", { name: "Deployment Management" });
    await waitFor(() => {
        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/deployment/pending"
        );
    });
    await waitFor(() => {
        expect(screen.queryByText("Loading deployment information..."))
            .not.toBeInTheDocument();
    });
}

function getCard(title) {
    const heading = screen.getByText(title);
    return heading.closest(".rm-deployment-card");
}

describe("ReleaseManagerDeployment Component", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        configureApi();
        vi.spyOn(window, "confirm").mockReturnValue(true);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("renders the deployment management heading and description", async () => {
        await renderPage();

        expect(
            screen.getByRole("heading", { name: "Deployment Management" })
        ).toBeInTheDocument();
        expect(
            screen.getByText("Manage and monitor your project deployments")
        ).toBeInTheDocument();
    });

    it("loads pending deployment requests from the API", async () => {
        await renderPage();

        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/deployment/pending"
        );
        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/CR-101/deployments"
        );
        expect(screen.getByText("Login Feature Update")).toBeInTheDocument();
    });

    it("displays summary counts and an unscheduled pending request", async () => {
        await renderPage();

        const pendingLabel = screen.getByText("Pending", {
            selector: "p",
        });
        expect(pendingLabel.parentElement).toHaveTextContent("1");
        expect(screen.getByText("No scheduled deployments")).toBeInTheDocument();
        expect(screen.getByText("No active deployments")).toBeInTheDocument();
        expect(screen.getByText("No deployment history")).toBeInTheDocument();
        expect(screen.getByText("Project ID: P-101")).toBeInTheDocument();
        expect(screen.getByText("Version: 2")).toBeInTheDocument();
    });

    it("shows empty states when there are no pending requests or deployments", async () => {
        configureApi({ requests: [] });

        await renderPage();

        expect(screen.getByText("No pending requests")).toBeInTheDocument();
        expect(screen.getByText("No scheduled deployments")).toBeInTheDocument();
        expect(screen.getByText("No active deployments")).toBeInTheDocument();
        expect(screen.getByText("No deployment history")).toBeInTheDocument();
    });

    it("displays deployments in the correct status columns", async () => {
        configureApi({
            requests: [pendingRequest],
            deploymentsByRequest: {
                "CR-101": [
                    scheduledDeployment,
                    inProgressDeployment,
                    completedDeployment,
                ],
            },
        });

        await renderPage();

        expect(screen.getByText(/DEP-201/)).toBeInTheDocument();
        expect(screen.getByText(/DEP-202/)).toBeInTheDocument();
        expect(screen.getByText(/DEP-203/)).toBeInTheDocument();
        expect(screen.getByText("No pending requests")).toBeInTheDocument();

        expect(screen.getByRole("heading", { name: "Scheduled" }).parentElement)
            .toHaveTextContent("1");
        expect(screen.getByRole("heading", { name: "In Progress" }).parentElement)
            .toHaveTextContent("1");
        expect(screen.getByRole("heading", { name: "Completed / Failed" }).parentElement)
            .toHaveTextContent("1");
    });

    it("opens the schedule deployment modal", async () => {
        await renderPage();

        fireEvent.click(
            screen.getByRole("button", { name: "Schedule Deployment" })
        );

        expect(
            screen.getByRole("heading", { name: "Schedule Deployment" })
        ).toBeInTheDocument();
        expect(screen.getByDisplayValue("Login Feature Update"))
            .toBeInTheDocument();
        expect(screen.getByPlaceholderText("Enter environment"))
            .toHaveValue("DEVELOPMENT");
    });

    it("closes the schedule modal using Cancel", async () => {
        await renderPage();

        fireEvent.click(
            screen.getByRole("button", { name: "Schedule Deployment" })
        );
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

        expect(
            screen.queryByRole("heading", { name: "Schedule Deployment" })
        ).not.toBeInTheDocument();
    });

    it("validates the deployment environment before scheduling", async () => {
        await renderPage();

        fireEvent.click(
            screen.getByRole("button", { name: "Schedule Deployment" })
        );
        fireEvent.change(screen.getByPlaceholderText("Enter environment"), {
            target: { value: "   " },
        });
        fireEvent.change(
            document.querySelector('input[type="datetime-local"]'),
            { target: { value: "2099-12-20T10:00" } }
        );
        fireEvent.click(
            within(document.querySelector(".rm-modal-dialog form")).getByRole(
                "button",
                { name: "Schedule Deployment" }
            )
        );

        expect(
            await screen.findByText("Please select an environment.")
        ).toBeInTheDocument();
        expect(api.post).not.toHaveBeenCalled();
    });

    it("validates the deployment start date before scheduling", async () => {
        await renderPage();

        fireEvent.click(
            screen.getByRole("button", { name: "Schedule Deployment" })
        );
        const startDateInput = document.querySelector('input[type="datetime-local"]');
        expect(startDateInput).toBeRequired();
        expect(startDateInput).toHaveValue("");

        // Native required validation prevents the form submit handler from running.
        fireEvent.click(
            within(document.querySelector(".rm-modal-dialog form")).getByRole(
                "button",
                { name: "Schedule Deployment" }
            )
        );

        expect(api.post).not.toHaveBeenCalled();
    });

    it("schedules a deployment with the expected API payload", async () => {
        await renderPage();

        fireEvent.click(
            screen.getByRole("button", { name: "Schedule Deployment" })
        );

        fireEvent.change(screen.getByPlaceholderText("Enter environment"), {
            target: { value: "STAGING" },
        });
        fireEvent.change(
            document.querySelector('input[type="datetime-local"]'),
            { target: { value: "2099-12-20T10:30" } }
        );
        fireEvent.change(
            screen.getByPlaceholderText("Optional deployment notes"),
            { target: { value: "  Release notes  " } }
        );

        fireEvent.click(
            within(document.querySelector(".rm-modal-dialog form")).getByRole(
                "button",
                { name: "Schedule Deployment" }
            )
        );

        const expectedUtc = new Date("2099-12-20T10:30")
            .toISOString()
            .slice(0, -1);

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                "/change-requests/CR-101/deployments",
                {
                    change_request_id: "CR-101",
                    environment: "STAGING",
                    start_at: expectedUtc,
                    notes: "Release notes",
                }
            );
        });

        expect(
            await screen.findByText("Deployment scheduled successfully.")
        ).toBeInTheDocument();
        expect(
            screen.queryByRole("heading", { name: "Schedule Deployment" })
        ).not.toBeInTheDocument();
    });

    it("shows an API error when scheduling fails", async () => {
        api.post.mockRejectedValueOnce({
            response: { data: { detail: "Scheduling failed" } },
        });

        await renderPage();
        fireEvent.click(
            screen.getByRole("button", { name: "Schedule Deployment" })
        );
        fireEvent.change(
            document.querySelector('input[type="datetime-local"]'),
            { target: { value: "2099-12-20T10:30" } }
        );
        fireEvent.click(
            within(document.querySelector(".rm-modal-dialog form")).getByRole(
                "button",
                { name: "Schedule Deployment" }
            )
        );

        expect(await screen.findByText("Scheduling failed"))
            .toBeInTheDocument();
    });

    it("starts a scheduled deployment after confirmation", async () => {
        configureApi({
            deploymentsByRequest: { "CR-101": [scheduledDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Start" }));

        expect(window.confirm).toHaveBeenCalledWith(
            "Are you sure you want to start this deployment?"
        );
        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                "/change-requests/deployments/DEP-201/start"
            );
        });
        expect(
            await screen.findByText("Deployment started successfully.")
        ).toBeInTheDocument();
    });

    it("does not start a deployment when confirmation is cancelled", async () => {
        window.confirm.mockReturnValue(false);
        configureApi({
            deploymentsByRequest: { "CR-101": [scheduledDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Start" }));

        expect(api.post).not.toHaveBeenCalled();
    });

    it("completes an in-progress deployment after confirmation", async () => {
        configureApi({
            deploymentsByRequest: { "CR-101": [inProgressDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Complete" }));

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                "/change-requests/deployments/DEP-202/complete"
            );
        });
        expect(
            await screen.findByText("Deployment completed successfully.")
        ).toBeInTheDocument();
    });

    it("opens the failure modal and validates the failure reason", async () => {
        configureApi({
            deploymentsByRequest: { "CR-101": [inProgressDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Fail" }));

        expect(
            screen.getByRole("heading", { name: "Mark Deployment as Failed" })
        ).toBeInTheDocument();

        const failureReason = screen.getByPlaceholderText("Enter failure reason");

        // The component uses the native HTML required attribute. The browser
        // blocks an empty form submission before React's submit handler runs.
        expect(failureReason).toBeRequired();
        expect(failureReason).toHaveValue("");
        expect(api.post).not.toHaveBeenCalled();
    });

    it("submits a deployment failure with reason and incident reference", async () => {
        configureApi({
            deploymentsByRequest: { "CR-101": [inProgressDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Fail" }));

        fireEvent.change(screen.getByPlaceholderText("Enter failure reason"), {
            target: { value: "  Health check failed  " },
        });
        fireEvent.change(screen.getByPlaceholderText("Optional incident reference"), {
            target: { value: "  INC-900  " },
        });
        fireEvent.click(
            screen.getByRole("button", { name: "Confirm Failure" })
        );

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                "/change-requests/deployments/DEP-202/fail",
                {
                    failure_reason: "Health check failed",
                    incident_ref: "INC-900",
                }
            );
        });
        expect(
            await screen.findByText("Deployment marked as failed.")
        ).toBeInTheDocument();
    });

    it("opens the rollback modal and validates the rollback reason", async () => {
        configureApi({
            deploymentsByRequest: { "CR-101": [completedDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Rollback" }));

        expect(
            screen.getByRole("heading", { name: "Rollback Deployment" })
        ).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText("Enter rollback reason"), {
            target: { value: "no" },
        });
        fireEvent.click(
            screen.getByRole("button", { name: "Confirm Rollback" })
        );

        expect(
            await screen.findByText(
                "Rollback reason must contain at least 3 characters."
            )
        ).toBeInTheDocument();
        expect(api.post).not.toHaveBeenCalled();
    });

    it("submits a deployment rollback with a valid reason", async () => {
        configureApi({
            deploymentsByRequest: { "CR-101": [completedDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Rollback" }));

        fireEvent.change(screen.getByPlaceholderText("Enter rollback reason"), {
            target: { value: "  Critical issue found  " },
        });
        fireEvent.click(
            screen.getByRole("button", { name: "Confirm Rollback" })
        );

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                "/change-requests/deployments/DEP-203/rollback",
                { rollback_reason: "Critical issue found" }
            );
        });
        expect(
            await screen.findByText("Deployment rolled back successfully.")
        ).toBeInTheDocument();
    });

    it("loads and displays deployment logs", async () => {
        configureApi({
            deploymentsByRequest: { "CR-101": [scheduledDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Logs" }));

        expect(
            await screen.findByRole("heading", { name: "Deployment Logs" })
        ).toBeInTheDocument();
        expect(
            await screen.findByText("Build completed successfully")
        ).toBeInTheDocument();
        expect(api.get).toHaveBeenCalledWith(
            "/change-requests/deployments/DEP-201/logs"
        );
    });

    it("shows the empty state when no deployment logs are returned", async () => {
        api.get.mockImplementation(async (url) => {
            if (url === "/change-requests/deployment/pending") {
                return { data: { change_requests: [pendingRequest] } };
            }
            if (url === "/change-requests/CR-101/deployments") {
                return { data: { deployments: [scheduledDeployment] } };
            }
            if (url === "/change-requests/deployments/DEP-201/logs") {
                return { data: { logs: [] } };
            }
            throw new Error(`Unexpected GET request: ${url}`);
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Logs" }));

        expect(
            await screen.findByText("No deployment logs available.")
        ).toBeInTheDocument();
    });

    it("refreshes deployment information when Refresh is clicked", async () => {
        await renderPage();

        fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

        await waitFor(() => {
            expect(api.get).toHaveBeenCalledTimes(4);
        });
    });

    it("shows an error when the pending deployment API fails", async () => {
        api.get.mockRejectedValueOnce({
            response: { data: { detail: "Unable to load pending requests" } },
        });

        render(<ReleaseManagerDeployment />);

        expect(
            await screen.findByText("Unable to load pending requests")
        ).toBeInTheDocument();
    });

    it("dismisses the success message", async () => {
        configureApi({
            deploymentsByRequest: { "CR-101": [scheduledDeployment] },
        });

        await renderPage();

        const card = getCard("Login Feature Update");
        fireEvent.click(within(card).getByRole("button", { name: "Start" }));

        const message = await screen.findByText(
            "Deployment started successfully."
        );
        const alert = message.closest(".alert");

        fireEvent.click(within(alert).getByRole("button"));

        expect(
            screen.queryByText("Deployment started successfully.")
        ).not.toBeInTheDocument();
    });

    it("dismisses an error message", async () => {
        api.get.mockRejectedValueOnce({
            response: { data: { detail: "Deployment API error" } },
        });

        render(<ReleaseManagerDeployment />);

        const message = await screen.findByText("Deployment API error");
        const alert = message.closest(".alert");

        fireEvent.click(within(alert).getByRole("button"));

        expect(
            screen.queryByText("Deployment API error")
        ).not.toBeInTheDocument();
    });
});
