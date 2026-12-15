import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ErrorState } from "./ErrorState.tsx";

describe("ErrorState", () => {
  it("is an alert with the title and description", () => {
    render(<ErrorState title="The lists didn't load." description="Check the connection." />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("The lists didn't load.");
    expect(alert.textContent).toContain("Check the connection.");
  });

  it("retries from the Try again button", async () => {
    const onRetry = vi.fn<() => void>();
    render(<ErrorState title="Failed" onRetry={onRetry} retryLabel="Try again" />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("has no button without onRetry", () => {
    render(<ErrorState title="Failed" retryLabel="Try again" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
