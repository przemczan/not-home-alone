import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ItemLink } from "./ItemLink.tsx";

describe("ItemLink", () => {
  it("shows an available item as one link with its title and module name", () => {
    render(<ItemLink state="available" title="Pasta night" moduleName="Notes" href="/notes/42" />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/notes/42");
    expect(links[0]?.textContent).toContain("Pasta night");
    expect(links[0]?.textContent).toContain("Notes");
  });

  it("renders the link with renderLink when given", () => {
    render(
      <ItemLink
        state="available"
        title="Pasta night"
        moduleName="Notes"
        href="/notes/42"
        renderLink={({ href, children, className }) => (
          <a data-router="yes" href={href} className={className}>
            {children}
          </a>
        )}
      />,
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("data-router")).toBe("yes");
    expect(link.getAttribute("href")).toBe("/notes/42");
  });

  it("shows Untitled for an empty title", () => {
    render(<ItemLink state="available" title="" moduleName="Notes" href="/notes/42" />);
    expect(screen.getByRole("link").textContent).toContain("Untitled");
  });

  it("uses the given labels", () => {
    render(
      <ItemLink
        state="available"
        moduleName="Notatki"
        href="/notes/42"
        labels={{ untitled: "Bez tytułu" }}
      />,
    );
    expect(screen.getByRole("link").textContent).toContain("Bez tytułu");
  });

  it("shows a switched-off module as plain text, with no link and no title", () => {
    render(
      <ItemLink state="switched-off" title="Secret title" moduleName="Notes" href="/notes/1" />,
    );
    expect(screen.getByText("Notes is switched off")).toBeTruthy();
    expect(screen.queryByText("Secret title")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows an item that isn't available as plain text, with no link and no title", () => {
    render(
      <ItemLink state="not-available" title="Secret title" moduleName="Notes" href="/notes/1" />,
    );
    expect(screen.getByText("Not available")).toBeTruthy();
    expect(screen.queryByText("Secret title")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
