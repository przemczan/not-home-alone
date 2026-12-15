import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Disclosure } from "./Disclosure.tsx";

describe("Disclosure", () => {
  it("starts closed, and opens and closes from its title, a button that controls the content", async () => {
    render(<Disclosure title="How to set this up">Steps</Disclosure>);
    const title = screen.getByRole("button", { name: "How to set this up" });
    expect(title.getAttribute("aria-expanded")).toBe("false");
    // Kept in the page while closed, only hidden, so form fields in it keep their values.
    expect(screen.getByText("Steps").hidden).toBe(true);
    await userEvent.click(title);
    expect(title.getAttribute("aria-expanded")).toBe("true");
    const content = screen.getByText("Steps");
    expect(content.hidden).toBe(false);
    expect(title.getAttribute("aria-controls")).toBe(content.id);
    await userEvent.click(title);
    expect(title.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("Steps").hidden).toBe(true);
  });

  it("opens and closes from the keyboard", async () => {
    render(<Disclosure title="How to set this up">Steps</Disclosure>);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("true");
    await userEvent.keyboard(" ");
    expect(screen.getByRole("button").getAttribute("aria-expanded")).toBe("false");
  });

  it("starts open when asked", () => {
    render(
      <Disclosure title="How to set this up" defaultOpen>
        Steps
      </Disclosure>,
    );
    expect(
      screen.getByRole("button", { name: "How to set this up" }).getAttribute("aria-expanded"),
    ).toBe("true");
    expect(screen.getByText("Steps").hidden).toBe(false);
  });
});
