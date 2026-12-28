
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { AuthProvider, useAuth } from "../context/AuthContext";
import api from "../services/api";

vi.mock("../services/api", () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
    },
}));

function AuthTestComponent() {
    const { user, loading, logout } = useAuth();

    if (loading) {
        return <p>Loading...</p>;
    }

    return (
        <div>
            <p data-testid="user-status">
                {user ? user.name : "No user"}
            </p>

            <button onClick={logout}>
                Logout
            </button>
        </div>
    );
}

function renderAuthComponent() {
    return render(
        <AuthProvider>
            <AuthTestComponent />
        </AuthProvider>
    );
}

describe("ECRMS Authentication Context", () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("should load authenticated user successfully", async () => {
        api.get.mockResolvedValue({
            data: {
                id: 1,
                name: "Admin User",
                email: "admin@example.com",
            },
        });

        renderAuthComponent();

        expect(
            await screen.findByText("Admin User")
        ).toBeInTheDocument();

        expect(api.get).toHaveBeenCalledWith("/auth/me");
    });

    it("should set user to null when authentication returns 401", async () => {
        api.get.mockRejectedValue({
            response: { status: 401 },
        });

        renderAuthComponent();

        expect(
            await screen.findByText("No user")
        ).toBeInTheDocument();
    });

    it("should handle authentication API failure", async () => {
        const consoleSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});

        api.get.mockRejectedValue({
            response: { status: 500 },
        });

        renderAuthComponent();

        expect(
            await screen.findByText("No user")
        ).toBeInTheDocument();

        expect(consoleSpy).toHaveBeenCalled();

        consoleSpy.mockRestore();
    });

    it("should clear user after successful logout", async () => {
        const user = userEvent.setup();

        api.get.mockResolvedValue({
            data: {
                id: 1,
                name: "Admin User",
            },
        });

        api.post.mockResolvedValue({ data: {} });

        renderAuthComponent();

        expect(
            await screen.findByText("Admin User")
        ).toBeInTheDocument();

        await user.click(
            screen.getByRole("button", { name: "Logout" })
        );

        await waitFor(() => {
            expect(screen.getByText("No user")).toBeInTheDocument();
        });

        expect(api.post).toHaveBeenCalledWith("/auth/logout");
    });

    it("should clear user even when logout API fails", async () => {
        const user = userEvent.setup();

        const consoleSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});

        api.get.mockResolvedValue({
            data: {
                id: 1,
                name: "Admin User",
            },
        });

        api.post.mockRejectedValue(new Error("Logout failed"));

        renderAuthComponent();

        expect(
            await screen.findByText("Admin User")
        ).toBeInTheDocument();

        await user.click(
            screen.getByRole("button", { name: "Logout" })
        );

        await waitFor(() => {
            expect(screen.getByText("No user")).toBeInTheDocument();
        });

        expect(consoleSpy).toHaveBeenCalled();

        consoleSpy.mockRestore();
    });

});
