import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Logo } from "./Logo.tsx";
import { MARK_CORNER_RADIUS, MARK_VIEW_BOX, mark } from "./mark.ts";
import { Wordmark } from "./Wordmark.tsx";

/** The element's first child, which the test expects to be an HTML element. */
function firstChild(parent: Element | null): HTMLElement {
  const child = parent?.firstElementChild;
  if (!(child instanceof HTMLElement)) throw new Error("expected an HTML element");
  return child;
}

describe("Logo", () => {
  it("shows the mark and the name as live text", () => {
    const { container } = render(<Logo />);

    expect(screen.getByText("NotHomeAlone")).toBeDefined();
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("img")).toBeNull();
  });

  it("shows only the mark, named NotHomeAlone, with variant mark", () => {
    render(<Logo variant="mark" />);

    expect(screen.getByRole("img", { name: "NotHomeAlone" })).toBeDefined();
    expect(screen.queryByText("NotHomeAlone")).toBeNull();
  });

  it.each(["horizontal", "mark"] as const)(
    "%s: draws mark.ts, the square in bg and the drawing in accent, with no raw colour or <style>",
    (variant) => {
      const { container } = render(<Logo variant={variant} />);
      const svg = container.querySelector("svg");
      const square = container.querySelector("rect");
      const roof = container.querySelector("path");
      const dots = [...container.querySelectorAll("circle")];

      expect(svg?.getAttribute("viewBox")).toBe(MARK_VIEW_BOX);
      expect(square?.getAttribute("rx")).toBe(String(MARK_CORNER_RADIUS));
      expect(square?.getAttribute("class")).toBe("fill-background");
      expect(roof?.getAttribute("d")).toBe(mark.roof);
      expect(roof?.getAttribute("stroke-width")).toBe(String(mark.roofWidth));
      expect(roof?.getAttribute("stroke-linecap")).toBe("round");
      expect(roof?.getAttribute("class")).toBe("stroke-indicator");
      expect(
        dots.map((dot) => ({
          cx: Number(dot.getAttribute("cx")),
          cy: Number(dot.getAttribute("cy")),
          r: Number(dot.getAttribute("r")),
        })),
      ).toEqual(mark.dots);
      for (const dot of dots) expect(dot.getAttribute("class")).toBe("fill-indicator");
      expect(container.querySelector("style")).toBeNull();
      expect(container.innerHTML).not.toMatch(
        /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(|currentColor/i,
      );
    },
  );

  it("draws the mark at 32px by default, the name at three quarters of it", () => {
    const { container } = render(<Logo />);
    const root = firstChild(container);

    expect(root.style.getPropertyValue("--nha-logo-size")).toBe("32px");
    expect(screen.getByText("NotHomeAlone").style.getPropertyValue("--nha-wordmark-size")).toBe(
      "24px",
    );
  });

  it("is sized by the size prop", () => {
    const { container } = render(<Logo size={48} />);

    expect(firstChild(container).style.getPropertyValue("--nha-logo-size")).toBe("48px");
    expect(screen.getByText("NotHomeAlone").style.getPropertyValue("--nha-wordmark-size")).toBe(
      "36px",
    );
  });

  it.each([
    ["auto", null],
    ["light", "light"],
    ["dark", "dark"],
  ] as const)("tone %s reads its colours from the %s theme", (tone, theme) => {
    const { container } = render(<Logo tone={tone} />);

    expect(firstChild(container).getAttribute("data-theme")).toBe(theme);
    expect(screen.getByText("NotHomeAlone").getAttribute("data-theme")).toBe(theme);
    expect(container.querySelector("rect")?.getAttribute("class")).toBe("fill-background");
  });
});

describe("Wordmark", () => {
  it("renders the name in Geist semibold, tight tracking, foreground", () => {
    render(<Wordmark />);
    const name = screen.getByText("NotHomeAlone");

    expect(name.className).toContain("font-sans");
    expect(name.className).toContain("font-semibold");
    expect(name.className).toContain("tracking-tight");
    expect(name.className).toContain("text-foreground");
  });
});
