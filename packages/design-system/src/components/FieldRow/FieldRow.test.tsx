import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FieldRow } from "./FieldRow.tsx";

describe("FieldRow", () => {
  it("lays its children side by side in a flex row, 8px apart", () => {
    const { container } = render(
      <FieldRow className="mt-2">
        <span>Date</span>
        <span>Time</span>
      </FieldRow>,
    );
    const row = container.firstElementChild;
    expect(row?.classList).toContain("flex");
    expect(row?.classList).toContain("gap-2");
    expect(row?.classList).toContain("mt-2");
    expect(row?.classList).not.toContain("flex-col");
    expect([...(row?.children ?? [])].map((child) => child.textContent)).toEqual(["Date", "Time"]);
    expect(screen.getByText("Time")).toBeTruthy();
  });
});
