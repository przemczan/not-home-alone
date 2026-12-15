import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageLayout } from "./PageLayout.tsx";

const layout = (container: HTMLElement) => {
  const element = container.querySelector<HTMLElement>("[data-slot=page-layout]");
  if (element === null) throw new Error("No layout");
  return element;
};

describe("PageLayout", () => {
  it("is wide by default", () => {
    const { container } = render(<PageLayout>Body</PageLayout>);
    expect(layout(container).classList).toContain("max-w-content");
    expect(layout(container).classList).not.toContain("max-w-content-narrow");
  });

  it("is narrow for width narrow", () => {
    const { container } = render(<PageLayout width="narrow">Body</PageLayout>);
    expect(layout(container).classList).toContain("max-w-content-narrow");
  });

  it("fills the room left, with no max width", () => {
    const { container } = render(<PageLayout fill>Body</PageLayout>);
    const { classList } = layout(container);
    expect(classList).toContain("flex-1");
    expect([...classList].some((name) => name.startsWith("max-w-"))).toBe(false);
  });

  it("renders the header before the children", () => {
    const { container } = render(<PageLayout header={<h1>Title</h1>}>Body</PageLayout>);
    const children = [...layout(container).childNodes];
    expect(children[0]).toBe(screen.getByRole("heading", { name: "Title" }));
    expect(children[1]?.textContent).toBe("Body");
  });
});
