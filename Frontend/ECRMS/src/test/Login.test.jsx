
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";

import Login from "../pages/Login";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

// Mock API
vi.mock("../services/api", () => ({
    default: {
        post: vi.fn(),
    },
}));

// Mock authentication context
vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

// Render Login component
function renderLogin() {
    return render(
        <MemoryRouter initialEntries={["/login"]}>
            <Routes>
                <Route path="/login" element={<Login />} />
                <Route
                    path="/"
                    element={<h1>Dashboard Page</h1>}
                />
                <Route
                    path="/register"
                    element={<h1>Register Page</h1>}
                />
            </Routes>
        </MemoryRouter>
    );
}

describe("ECRMS Login Page Testing", () => {

    beforeEach(() => {
        vi.clearAllMocks();

        useAuth.mockReturnValue({
            checkAuth: vi.fn(),
        });
    });

    // Test 1: Login page rendering
    it("should render login page successfully", () => {

        renderLogin();

        expect(
            screen.getByText("Welcome Back")
        ).toBeInTheDocument();

        expect(
            screen.getByRole("button", { name: "Login" })
        ).toBeInTheDocument();

        expect(
            screen.getByText("Create Account")
        ).toBeInTheDocument();
    });

    // Test 2: Email and password inputs
    it("should display email and password fields", () => {

        renderLogin();

        expect(
            screen.getByPlaceholderText(
                "Enter your email address"
            )
        ).toBeInTheDocument();

        expect(
            screen.getByPlaceholderText(
                "Enter your password"
            )
        ).toBeInTheDocument();
    });

    // Test 3: Empty email validation
    it("should display required email validation", async () => {

        const user = userEvent.setup();

        renderLogin();

        await user.click(
            screen.getByRole("button", { name: "Login" })
        );

        expect(
            screen.getByText("Email address is required.")
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // Test 4: Invalid email validation
    it("should display invalid email validation", async () => {

        const user = userEvent.setup();

        renderLogin();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your email address"
            ),
            "invalid-email"
        );

        await user.type(
            screen.getByPlaceholderText(
                "Enter your password"
            ),
            "password123"
        );

        await user.click(
            screen.getByRole("button", { name: "Login" })
        );

        expect(
            screen.getByText("Enter a valid email address.")
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // Test 5: Empty password validation
    it("should display required password validation", async () => {

        const user = userEvent.setup();

        renderLogin();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your email address"
            ),
            "admin@example.com"
        );

        await user.click(
            screen.getByRole("button", { name: "Login" })
        );

        expect(
            screen.getByText("Password is required.")
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // Test 6: Password visibility
    it("should toggle password visibility", async () => {

        const user = userEvent.setup();

        renderLogin();

        const passwordInput = screen.getByPlaceholderText(
            "Enter your password"
        );

        expect(passwordInput).toHaveAttribute(
            "type",
            "password"
        );

        await user.click(
            screen.getByRole("button", { name: "Show" })
        );

        expect(passwordInput).toHaveAttribute(
            "type",
            "text"
        );

        await user.click(
            screen.getByRole("button", { name: "Hide" })
        );

        expect(passwordInput).toHaveAttribute(
            "type",
            "password"
        );
    });

    // Test 7: Successful login
    it("should login successfully and navigate to dashboard", async () => {

        const user = userEvent.setup();

        const checkAuth = vi.fn().mockResolvedValue({
            id: 1,
            name: "Admin User",
            roles: ["Admin"],
        });

        useAuth.mockReturnValue({ checkAuth });

        api.post.mockResolvedValue({
            data: {
                message: "Login successful!",
            },
        });

        renderLogin();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your email address"
            ),
            "admin@example.com"
        );

        await user.type(
            screen.getByPlaceholderText(
                "Enter your password"
            ),
            "password123"
        );

        await user.click(
            screen.getByRole("button", { name: "Login" })
        );

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                "/auth/login",
                {
                    email: "admin@example.com",
                    password: "password123",
                }
            );
        });

        expect(checkAuth).toHaveBeenCalled();

        expect(
            await screen.findByText("Dashboard Page")
        ).toBeInTheDocument();
    });

    // Test 8: Session verification failure
    it("should display error when session verification fails", async () => {

        const user = userEvent.setup();

        const checkAuth = vi.fn().mockResolvedValue(null);

        useAuth.mockReturnValue({ checkAuth });

        api.post.mockResolvedValue({
            data: {
                message: "Login successful!",
            },
        });

        const consoleSpy = vi
            .spyOn(console, "log")
            .mockImplementation(() => {});

        renderLogin();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your email address"
            ),
            "admin@example.com"
        );

        await user.type(
            screen.getByPlaceholderText(
                "Enter your password"
            ),
            "password123"
        );

        await user.click(
            screen.getByRole("button", { name: "Login" })
        );

        expect(
            await screen.findByText(
                "Login succeeded, but session verification failed. Please try again."
            )
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Dashboard Page")
        ).not.toBeInTheDocument();

        consoleSpy.mockRestore();
    });

    // Test 9: Invalid credentials
    it("should display server error for invalid credentials", async () => {

        const user = userEvent.setup();

        api.post.mockRejectedValue({
            response: {
                data: {
                    detail: "Incorrect email or password",
                },
            },
        });

        const consoleSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});

        renderLogin();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your email address"
            ),
            "admin@example.com"
        );

        await user.type(
            screen.getByPlaceholderText(
                "Enter your password"
            ),
            "wrongpassword"
        );

        await user.click(
            screen.getByRole("button", { name: "Login" })
        );

        expect(
            await screen.findByText(
                "Incorrect email or password"
            )
        ).toBeInTheDocument();

        consoleSpy.mockRestore();
    });

    // Test 10: Register navigation link
    it("should navigate to register page", async () => {

        const user = userEvent.setup();

        renderLogin();

        await user.click(
            screen.getByRole("link", {
                name: "Create Account",
            })
        );

        expect(
            screen.getByText("Register Page")
        ).toBeInTheDocument();
    });

});
