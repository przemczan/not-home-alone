import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FormActions } from "./FormActions.tsx";

describe("FormActions", () => {
  it("orders destructive, cancel, then primary", () => {
    render(
      <FormActions
        destructive={<button type="button">Delete</button>}
        cancel={<button type="button">Cancel</button>}
        primary={<button type="submit">Save</button>}
      />,
    );
    const names = screen.getAllByRole("button").map((button) => button.textContent);
    expect(names).toEqual(["Delete", "Cancel", "Save"]);
  });

  it("renders the error above the buttons", () => {
    render(
      <FormActions
        error={<div role="alert">It failed</div>}
        cancel={<button type="button">Cancel</button>}
        primary={<button type="submit">Save</button>}
      />,
    );
    const alert = screen.getByRole("alert");
    const first = screen.getByRole("button", { name: "Cancel" });
    expect(alert.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("renders the primary alone", () => {
    render(<FormActions primary={<button type="submit">Save</button>} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
