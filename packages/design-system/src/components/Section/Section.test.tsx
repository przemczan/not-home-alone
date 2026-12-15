import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Section } from "./Section.tsx";

describe("Section", () => {
  it("is a region named by its h2, with description, actions and content", () => {
    render(
      <Section
        title="Devices"
        description="Where you are signed in."
        actions={<button type="button">Sign out others</button>}
      >
        Content
      </Section>,
    );
    const region = screen.getByRole("region", { name: "Devices" });
    expect(screen.getByRole("heading", { level: 2, name: "Devices" })).toBeTruthy();
    expect(region.textContent).toContain("Where you are signed in.");
    expect(region.textContent).toContain("Content");
    expect(screen.getByRole("button", { name: "Sign out others" })).toBeTruthy();
  });

  it("leaves out the description and actions", () => {
    const { container } = render(<Section title="Devices" />);
    expect(container.querySelector("p")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
