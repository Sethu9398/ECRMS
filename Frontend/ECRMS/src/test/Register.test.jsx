
import {
    describe,
    it,
    expect,
    vi,
    beforeEach,
    afterEach,
} from "vitest";

import {
    render,
    screen,
    waitFor,
} from "@testing-library/react";

import userEvent from "@testing-library/user-event";

import {
    MemoryRouter,
    Routes,
    Route,
} from "react-router-dom";

import Register from "../pages/Register";
import api from "../services/api";

// Mock API
vi.mock("../services/api", () => ({
    default: {
        post: vi.fn(),
    },
}));

// Render Register component
function renderRegister() {
    return render(
        <MemoryRouter initialEntries={["/register"]}>
            <Routes>
                <Route
                    path="/register"
                    element={<Register />}
                />

                <Route
                    path="/login"
                    element={<h1>Login Page</h1>}
                />
            </Routes>
        </MemoryRouter>
    );
}

describe("ECRMS Register Page Testing", () => {

    beforeEach(() => {
        vi.clearAllMocks();

        vi.stubEnv(
            "VITE_DEVELOPER_ROLE_ID",
            "developer-test-role-id"
        );
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    });

    // Test 1: Register page rendering

    it("should render registration page successfully", () => {

        renderRegister();

        // Check registration heading
        expect(
            screen.getByRole("heading", {
                name: "Create Account",
            })
        ).toBeInTheDocument();

        // Check registration subtitle
        expect(
            screen.getByText(
                "Join ECRMS and manage your work efficiently."
            )
        ).toBeInTheDocument();

        // Check registration button
        expect(
            screen.getByRole("button", {
                name: "Create Account",
            })
        ).toBeInTheDocument();
    });

    // Test 2: Registration input fields
    it("should display all registration input fields", () => {

        renderRegister();

        expect(
            screen.getByPlaceholderText(
                "Enter your full name"
            )
        ).toBeInTheDocument();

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

        expect(
            screen.getByPlaceholderText(
                "Confirm your password"
            )
        ).toBeInTheDocument();
    });

    // Test 3: Empty form validation
    it("should display required validation for empty fields", async () => {

        const user = userEvent.setup();

        renderRegister();

        await user.click(
            screen.getByRole("button", {
                name: "Create Account",
            })
        );

        expect(
            screen.getByText("Full name is required.")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Email address is required.")
        ).toBeInTheDocument();

        expect(
            screen.getByText("Password is required.")
        ).toBeInTheDocument();

        expect(
            screen.getByText(
                "Please confirm your password."
            )
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // Test 4: Invalid email validation
    it("should display invalid email validation", async () => {

        const user = userEvent.setup();

        renderRegister();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your full name"
            ),
            "Admin User"
        );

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

        await user.type(
            screen.getByPlaceholderText(
                "Confirm your password"
            ),
            "password123"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Create Account",
            })
        );

        expect(
            screen.getByText(
                "Enter a valid email address."
            )
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // Test 5: Password mismatch validation
    it("should display password mismatch error", async () => {

        const user = userEvent.setup();

        renderRegister();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your full name"
            ),
            "Admin User"
        );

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

        await user.type(
            screen.getByPlaceholderText(
                "Confirm your password"
            ),
            "different123"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Create Account",
            })
        );

        expect(
            screen.getByText(
                "Passwords do not match."
            )
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // Test 6: Password visibility
    it("should toggle password visibility", async () => {

        const user = userEvent.setup();

        renderRegister();

        const passwordInput =
            screen.getByPlaceholderText(
                "Enter your password"
            );

        const confirmPasswordInput =
            screen.getByPlaceholderText(
                "Confirm your password"
            );

        expect(passwordInput).toHaveAttribute(
            "type",
            "password"
        );

        expect(confirmPasswordInput).toHaveAttribute(
            "type",
            "password"
        );

        const showButtons = screen.getAllByRole(
            "button",
            { name: "Show" }
        );

        await user.click(showButtons[0]);

        expect(passwordInput).toHaveAttribute(
            "type",
            "text"
        );

        await user.click(showButtons[1]);

        expect(confirmPasswordInput).toHaveAttribute(
            "type",
            "text"
        );
    });

    // Test 7: Successful registration
    it("should register user successfully", async () => {

        const user = userEvent.setup();

        api.post.mockResolvedValue({
            data: {
                message: "Registration successful",
            },
        });

        renderRegister();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your full name"
            ),
            "Admin User"
        );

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

        await user.type(
            screen.getByPlaceholderText(
                "Confirm your password"
            ),
            "password123"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Create Account",
            })
        );

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                "/auth/register",
                {
                    name: "Admin User",
                    email: "admin@example.com",
                    password: "password123",
                    role_id: "developer-test-role-id",
                }
            );
        });

        expect(
            await screen.findByText(
                "Registration successful! You can now login."
            )
        ).toBeInTheDocument();

        expect(
            screen.getByPlaceholderText(
                "Enter your full name"
            )
        ).toHaveValue("");
    });

    // Test 8: Missing developer role configuration
    it("should display configuration error when developer role ID is missing", async () => {

        const user = userEvent.setup();

        vi.stubEnv(
            "VITE_DEVELOPER_ROLE_ID",
            ""
        );

        renderRegister();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your full name"
            ),
            "Admin User"
        );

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

        await user.type(
            screen.getByPlaceholderText(
                "Confirm your password"
            ),
            "password123"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Create Account",
            })
        );

        expect(
            await screen.findByText(
                "Registration configuration error. Please contact support."
            )
        ).toBeInTheDocument();

        expect(api.post).not.toHaveBeenCalled();
    });

    // Test 9: Backend email error
    it("should display backend email error", async () => {

        const user = userEvent.setup();

        const consoleSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => { });

        api.post.mockRejectedValue({
            response: {
                data: {
                    detail: "Email already registered",
                },
            },
        });

        renderRegister();

        await user.type(
            screen.getByPlaceholderText(
                "Enter your full name"
            ),
            "Admin User"
        );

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

        await user.type(
            screen.getByPlaceholderText(
                "Confirm your password"
            ),
            "password123"
        );

        await user.click(
            screen.getByRole("button", {
                name: "Create Account",
            })
        );

        expect(
            await screen.findByText(
                "Email already registered"
            )
        ).toBeInTheDocument();

        consoleSpy.mockRestore();
    });

    // Test 10: Login navigation
    it("should navigate to login page", async () => {

        const user = userEvent.setup();

        renderRegister();

        await user.click(
            screen.getByRole("link", {
                name: "Login",
            })
        );

        expect(
            screen.getByText("Login Page")
        ).toBeInTheDocument();
    });

});
