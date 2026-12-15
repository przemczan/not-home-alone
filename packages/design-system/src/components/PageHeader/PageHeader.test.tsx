import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./PageHeader.tsx";

describe("PageHeader", () => {
  it("renders exactly one truncating h1", () => {
    const { container } = render(<PageHeader title="Users" />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    const heading = screen.getByRole("heading", { level: 1, name: "Users" });
    expect(heading.classList).toContain("truncate");
  });

  it("renders the description inside the header without tabs", () => {
    const { container } = render(<PageHeader title="Users" description="Everyone with access." />);
    const header = container.querySelector("[data-slot=page-header]");
    const description = screen.getByText("Everyone with access.");
    expect(header?.contains(description)).toBe(true);
    expect(description.classList).toContain("text-muted-foreground");
    expect(container.querySelector("[data-slot=page-header-tabs]")).toBeNull();
  });

  it("renders the tabs in a 48px bar and the description after it, outside the header", () => {
    const { container } = render(
      <PageHeader title="Settings" description="Who the family is.">
        <div role="tablist" aria-label="Sections" />
      </PageHeader>,
    );
    const header = container.querySelector("[data-slot=page-header]");
    const bar = container.querySelector("[data-slot=page-header-tabs]");
    const description = screen.getByText("Who the family is.");
    expect(bar?.classList).toContain("h-12");
    expect(bar?.contains(screen.getByRole("tablist"))).toBe(true);
    expect(header?.contains(bar)).toBe(true);
    expect(header?.contains(description)).toBe(false);
    expect(
      (header?.compareDocumentPosition(description) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("places eyebrow, meta and actions", () => {
    render(
      <PageHeader
        title="Marta Kowalska"
        eyebrow={<a href="/users">Users</a>}
        meta={<span>Active</span>}
        actions={<button type="button">Edit</button>}
        className="mb-6"
      />,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.nextElementSibling?.textContent).toBe("Active");
    expect(screen.getByRole("link", { name: "Users" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("places the details between the title row and the tab bar", () => {
    render(
      <PageHeader title="Marta Kowalska" details={<p>@marta</p>}>
        <div role="tablist" aria-label="Sections" />
      </PageHeader>,
    );
    const details = screen.getByText("@marta");
    expect(
      screen.getByRole("heading", { level: 1 }).compareDocumentPosition(details) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      details.compareDocumentPosition(screen.getByRole("tablist")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("puts the leading picture beside the title", () => {
    render(<PageHeader title="Marta Kowalska" leading={<span role="img" aria-label="Marta" />} />);
    const picture = screen.getByRole("img", { name: "Marta" });
    expect(
      picture.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("leaves out the optional parts", () => {
    const { container } = render(<PageHeader title="Users" />);
    expect(container.querySelector("p")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
