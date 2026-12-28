
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

import ProtectedRoute from "../components/ProtectedRoute";
import { useAuth } from "../context/AuthContext";

// Mock authentication context
vi.mock("../context/AuthContext", () => ({
    useAuth: vi.fn(),
}));

describe("ECRMS Protected Route Testing", () => {

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("should display loading spinner while authentication is loading", () => {

        useAuth.mockReturnValue({
            user: null,
            loading: true,
        });

        render(
            <MemoryRouter initialEntries={["/dashboard"]}>
                <Routes>
                    <Route
                        element={<ProtectedRoute />}
                    >
                        <Route
                            path="/dashboard"
                            element={<h1>Dashboard Page</h1>}
                        />
                    </Route>
                </Routes>
            </MemoryRouter>
        );

        expect(
            screen.getByText("Loading...")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Dashboard Page")
        ).not.toBeInTheDocument();
    });

    it("should redirect unauthenticated user to login", () => {

        useAuth.mockReturnValue({
            user: null,
            loading: false,
        });

        render(
            <MemoryRouter initialEntries={["/dashboard"]}>
                <Routes>
                    <Route
                        path="/login"
                        element={<h1>Login Page</h1>}
                    />

                    <Route element={<ProtectedRoute />}>
                        <Route
                            path="/dashboard"
                            element={<h1>Dashboard Page</h1>}
                        />
                    </Route>
                </Routes>
            </MemoryRouter>
        );

        expect(
            screen.getByText("Login Page")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Dashboard Page")
        ).not.toBeInTheDocument();
    });

    it("should allow authenticated user to access protected page", () => {

        useAuth.mockReturnValue({
            user: {
                id: 1,
                name: "Admin User",
            },
            loading: false,
        });

        render(
            <MemoryRouter initialEntries={["/dashboard"]}>
                <Routes>
                    <Route
                        path="/login"
                        element={<h1>Login Page</h1>}
                    />

                    <Route element={<ProtectedRoute />}>
                        <Route
                            path="/dashboard"
                            element={<h1>Dashboard Page</h1>}
                        />
                    </Route>
                </Routes>
            </MemoryRouter>
        );

        expect(
            screen.getByText("Dashboard Page")
        ).toBeInTheDocument();

        expect(
            screen.queryByText("Login Page")
        ).not.toBeInTheDocument();
    });

});
