
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import Home from "../pages/Home";

describe("Home Component", () => {

    it("renders the Dashboard heading", () => {
        render(<Home />);

        expect(
            screen.getByRole("heading", { name: "Dashboard" })
        ).toBeInTheDocument();
    });

    it("displays the welcome message", () => {
        render(<Home />);

        expect(
            screen.getByText(
                "Welcome to ECRMS. Manage your projects and collaborate with your team."
            )
        ).toBeInTheDocument();
    });

    it("renders the home page container", () => {
        const { container } = render(<Home />);

        expect(
            container.querySelector(".home-page")
        ).toBeInTheDocument();
    });

    it("sets the home page height to 1000px", () => {
        const { container } = render(<Home />);

        const homePage = container.querySelector(".home-page");

        expect(homePage).toHaveStyle({ height: "1000px" });
    });

    it("renders the welcome message with muted text styling", () => {
        render(<Home />);

        const paragraph = screen.getByText(
            "Welcome to ECRMS. Manage your projects and collaborate with your team."
        );

        expect(paragraph).toHaveClass("text-muted");
    });

});
