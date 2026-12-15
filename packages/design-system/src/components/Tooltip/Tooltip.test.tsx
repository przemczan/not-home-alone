import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Tooltip } from "./Tooltip.tsx";

function renderTooltip(props: { side?: "top" | "bottom" | "left" | "right"; open?: boolean } = {}) {
  return render(
    <>
      <Tooltip content="Export CSV" {...props}>
        <button type="button">Export</button>
      </Tooltip>
      <button type="button">Elsewhere</button>
    </>,
  );
}

const exportButton = () => screen.getByRole("button", { name: "Export" });

describe("Tooltip", () => {
  it("describes its trigger, hidden at first", () => {
    renderTooltip();
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByRole("button", { name: "Export", description: "Export CSV" })).toBeTruthy();
  });

  it("shows on keyboard focus, portalled into the body, and hides on blur", async () => {
    const { container } = renderTooltip();
    await userEvent.tab();
    expect(document.activeElement).toBe(exportButton());
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.textContent).toBe("Export CSV");
    expect(container.contains(tooltip)).toBe(false);
    await userEvent.tab();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("hides on Escape and keeps focus on the trigger", async () => {
    renderTooltip();
    await userEvent.tab();
    expect(screen.getByRole("tooltip")).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(document.activeElement).toBe(exportButton());
  });

  it("shows on hover after a short rest and hides on pointer leave", async () => {
    renderTooltip();
    await userEvent.hover(exportButton());
    expect((await screen.findByRole("tooltip")).textContent).toBe("Export CSV");
    await userEvent.unhover(exportButton());
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("shows on hovering a disabled trigger", async () => {
    render(
      <Tooltip content="Needs a connection">
        <button type="button" disabled>
          Share
        </button>
      </Tooltip>,
    );
    const share = screen.getByRole("button", { name: "Share" });
    const wrapper = share.parentElement;
    if (wrapper === null) throw new Error("No wrapper");
    await userEvent.hover(wrapper);
    expect((await screen.findByRole("tooltip")).textContent).toBe("Needs a connection");
  });

  it("stays open when forced, on the side asked for", async () => {
    renderTooltip({ open: true, side: "right" });
    expect(screen.getByRole("tooltip").textContent).toBe("Export CSV");
    expect(document.body.querySelector("[data-side='right']")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("tooltip")).toBeTruthy();
  });

  it("shows above the trigger by default, on the inverse fill", () => {
    renderTooltip({ open: true });
    const panel = document.body.querySelector<HTMLElement>("[data-side='top']");
    expect(panel?.classList).toContain("bg-inverse");
    expect(panel?.classList).toContain("z-tooltip");
  });
});
