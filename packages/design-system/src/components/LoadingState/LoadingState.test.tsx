import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoadingState } from "./LoadingState.tsx";

describe("LoadingState", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is a status named by its label, with three skeletons by default", () => {
    const { container } = render(<LoadingState label="Loading lists" />);
    expect(screen.getByRole("status", { name: "Loading lists" })).toBeTruthy();
    expect(container.querySelectorAll("[data-slot=skeleton]")).toHaveLength(3);
  });

  it("renders as many skeletons as rows", () => {
    const { container } = render(<LoadingState label="Loading" rows={5} />);
    expect(container.querySelectorAll("[data-slot=skeleton]")).toHaveLength(5);
  });

  it("shows the slow message only after 10 seconds", () => {
    render(<LoadingState label="Loading" slowMessage="Taking longer than usual." />);
    expect(screen.queryByText("Taking longer than usual.")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(9_999);
    });
    expect(screen.queryByText("Taking longer than usual.")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByText("Taking longer than usual.")).toBeTruthy();
  });

  it("shows no slow line without a slow message", () => {
    const { container } = render(<LoadingState label="Loading" />);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(container.querySelector("p")).toBeNull();
  });
});
