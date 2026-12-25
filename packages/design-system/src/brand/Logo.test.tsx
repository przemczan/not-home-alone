import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Logo } from "./Logo.tsx";
import { MARK_CORNER_RADIUS, MARK_VIEW_BOX, mark } from "./mark.ts";
import { LOGO_VIEW_BOX, name } from "./name.ts";

/** The element's first child, which the test expects to be an HTML element. */
function firstChild(parent: Element | null): HTMLElement {
  const child = parent?.firstElementChild;
  if (!(child instanceof HTMLElement)) throw new Error("expected an HTML element");
  return child;
}

describe("Logo", () => {
  it.each(["horizontal", "mark"] as const)("%s: is one image named NotHomeAlone", (variant) => {
    const { container } = render(<Logo variant={variant} />);

    expect(screen.getByRole("img", { name: "NotHomeAlone" })).toBeDefined();
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });

  it("draws the name in two tones, not in accent and homealone in the text colour", () => {
    const { container } = render(<Logo />);
    const paths = [...container.querySelectorAll("g path")];

    expect(container.querySelector("svg")?.getAttribute("viewBox")).toBe(LOGO_VIEW_BOX);
    expect(container.querySelector("g")?.getAttribute("transform")).toBe(name.transform);
    expect(paths.map((path) => [path.getAttribute("d"), path.getAttribute("class")])).toEqual([
      [name.not, "fill-indicator"],
      [name.homealone, "fill-foreground"],
    ]);
  });

  it("leaves the name out with variant mark", () => {
    const { container } = render(<Logo variant="mark" />);

    expect(container.querySelector("svg")?.getAttribute("viewBox")).toBe(MARK_VIEW_BOX);
    expect(container.querySelector("g")).toBeNull();
  });

  it.each(["horizontal", "mark"] as const)(
    "%s: draws mark.ts, the square in muted and the drawing in accent, with no raw colour or <style>",
    (variant) => {
      const { container } = render(<Logo variant={variant} />);
      const square = container.querySelector("rect");
      const roof = container.querySelector("path");
      const dots = [...container.querySelectorAll("circle")];

      expect(square?.getAttribute("rx")).toBe(String(MARK_CORNER_RADIUS));
      expect(square?.getAttribute("class")).toBe("fill-muted");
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

  it.each([
    ["horizontal", undefined, "220.7px"],
    ["horizontal", 64, "441.4px"],
    ["mark", undefined, "32px"],
    ["mark", 64, "64px"],
  ] as const)("%s at size %s is %s wide, its height in proportion", (variant, size, width) => {
    const { container } = render(
      <Logo variant={variant} {...(size === undefined ? {} : { size })} />,
    );

    expect(firstChild(container).style.getPropertyValue("--nha-logo-width")).toBe(width);
  });

  it.each([
    ["auto", null],
    ["light", "light"],
    ["dark", "dark"],
  ] as const)("tone %s reads its colours from the %s theme", (tone, theme) => {
    const { container } = render(<Logo tone={tone} />);

    expect(firstChild(container).getAttribute("data-theme")).toBe(theme);
    expect(container.querySelector("rect")?.getAttribute("class")).toBe("fill-muted");
  });
});
