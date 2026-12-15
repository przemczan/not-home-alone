import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./Checkbox.tsx";

describe("Checkbox", () => {
  it("renders a checkbox named by its label, described by its description", () => {
    render(<Checkbox label="Send weekly report" description="Every Monday at 08:00" />);
    const checkbox = screen.getByLabelText("Send weekly report");
    expect(checkbox).toBe(screen.getByRole("checkbox", { name: "Send weekly report" }));
    expect(checkbox.getAttribute("aria-describedby")).toBe(
      screen.getByText("Every Monday at 08:00").id,
    );
  });

  it("calls onChange with the new state, controlled", async () => {
    const onChange = vi.fn<(checked: boolean) => void>();
    render(<Checkbox label="Weekly" checked={false} onChange={onChange} />);
    await userEvent.click(screen.getByText("Weekly"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("toggles uncontrolled with the keyboard", async () => {
    render(<Checkbox aria-label="Weekly" defaultChecked />);
    const checkbox = screen.getByRole("checkbox", { name: "Weekly" });
    expect(checkbox.getAttribute("aria-checked")).toBe("true");
    checkbox.focus();
    await userEvent.keyboard(" ");
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
  });

  it("shows the indeterminate state as mixed", () => {
    const { rerender } = render(<Checkbox aria-label="Select all" checked={false} indeterminate />);
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox.getAttribute("aria-checked")).toBe("mixed");
    rerender(<Checkbox aria-label="Select all" checked={false} />);
    expect(checkbox.getAttribute("aria-checked")).toBe("false");
  });

  it("submits its name and value inside a form", () => {
    const { container } = render(
      <form>
        <Checkbox aria-label="Weekly" name="weekly" value="yes" defaultChecked />
      </form>,
    );
    const form = container.querySelector("form");
    expect(form === null ? null : new FormData(form).get("weekly")).toBe("yes");
  });

  it("forwards its ref and styles checked states in CSS", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Checkbox aria-label="Row" ref={ref} className="mt-2" />);
    const checkbox = screen.getByRole("checkbox");
    expect(ref.current).toBe(checkbox);
    expect(checkbox.classList).toContain("border-input");
    expect(checkbox.classList).toContain("data-[state=checked]:bg-indicator");
    expect(checkbox.classList).toContain("cursor-pointer");
    expect(checkbox.closest("label")?.classList).toContain("mt-2");
  });

  it("is disabled and ignores clicks", async () => {
    const onChange = vi.fn<(checked: boolean) => void>();
    render(<Checkbox label="Weekly" disabled onChange={onChange} />);
    const checkbox = screen.getByRole<HTMLButtonElement>("checkbox", { name: "Weekly" });
    expect(checkbox.disabled).toBe(true);
    await userEvent.click(checkbox);
    expect(onChange).not.toHaveBeenCalled();
  });
});
