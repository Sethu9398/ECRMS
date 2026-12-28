import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { RoleProvider, useRole } from "../context/RoleContext";

function RoleTestComponent() {
    const { activeRole, setActiveRole } = useRole();

    return (
        <div>
            <p data-testid="active-role">
                {activeRole || "No role selected"}
            </p>

            <button onClick={() => setActiveRole("Admin")}>
                Select Admin
            </button>

            <button onClick={() => setActiveRole("Developer")}>
                Select Developer
            </button>
        </div>
    );
}

describe("ECRMS Role Context Testing", () => {

    it("should have null as the initial active role", () => {
        render(
            <RoleProvider>
                <RoleTestComponent />
            </RoleProvider>
        );

        expect(
            screen.getByText("No role selected")
        ).toBeInTheDocument();
    });

    it("should update active role to Admin", async () => {
        const user = userEvent.setup();

        render(
            <RoleProvider>
                <RoleTestComponent />
            </RoleProvider>
        );

        await user.click(
            screen.getByRole("button", { name: "Select Admin" })
        );

        expect(
            screen.getByTestId("active-role")
        ).toHaveTextContent("Admin");
    });

    it("should update active role to Developer", async () => {
        const user = userEvent.setup();

        render(
            <RoleProvider>
                <RoleTestComponent />
            </RoleProvider>
        );

        await user.click(
            screen.getByRole("button", { name: "Select Developer" })
        );

        expect(
            screen.getByTestId("active-role")
        ).toHaveTextContent("Developer");
    });

    it("should allow changing the active role", async () => {
        const user = userEvent.setup();

        render(
            <RoleProvider>
                <RoleTestComponent />
            </RoleProvider>
        );

        await user.click(
            screen.getByRole("button", { name: "Select Admin" })
        );

        expect(
            screen.getByTestId("active-role")
        ).toHaveTextContent("Admin");

        await user.click(
            screen.getByRole("button", { name: "Select Developer" })
        );

        expect(
            screen.getByTestId("active-role")
        ).toHaveTextContent("Developer");
    });

});
