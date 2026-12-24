import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { Sidebar, type SidebarSection } from "./Sidebar.tsx";

const sections: SidebarSection[] = [
  { items: [{ id: "overview", label: "Overview", icon: "layout-dashboard" }] },
  {
    title: "Manage",
    items: [
      { id: "users", label: "Users", icon: "users", badge: 1284, href: "/users" },
      { id: "settings", label: "Settings", icon: "settings" },
    ],
  },
];

describe("Sidebar", () => {
  it("is the main navigation between its header and footer, with grouped items", () => {
    render(<Sidebar header={<span>Logo</span>} sections={sections} footer={<span>Jan</span>} />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const rail = nav.parentElement;
    expect(rail?.classList).toContain("w-sidebar");
    // The header and footer aren't destinations, so they sit beside the landmark, not in it.
    expect(within(nav).queryByText("Logo")).toBeNull();
    expect(within(nav).queryByText("Jan")).toBeNull();
    expect(rail?.firstElementChild?.textContent).toBe("Logo");
    expect(rail?.lastElementChild?.textContent).toBe("Jan");
    const manage = screen.getByRole("list", { name: "Manage" });
    expect(within(manage).getByRole("link", { name: /Users/ })).toBeTruthy();
    expect(within(manage).getByRole("button", { name: "Settings" })).toBeTruthy();
    expect(within(manage).getByText("1284")).toBeTruthy();
  });

  it("keeps the bottom items in the navigation, after the sections", async () => {
    const onSelect = vi.fn<(id: string, event: React.MouseEvent<HTMLElement>) => void>();
    render(
      <Sidebar
        sections={[{ items: [{ id: "overview", label: "Overview" }] }]}
        bottomItems={[{ id: "settings", label: "Settings" }]}
        activeId="settings"
        onSelect={onSelect}
      />,
    );
    const items = within(screen.getByRole("navigation")).getAllByRole("button");
    expect(items.map((item) => item.textContent)).toEqual(["Overview", "Settings"]);
    const settings = screen.getByRole("button", { name: "Settings" });
    expect(settings.getAttribute("aria-current")).toBe("page");
    await userEvent.click(settings);
    expect(onSelect).toHaveBeenCalledWith("settings", expect.objectContaining({ type: "click" }));
  });

  it("renders items with href as links and the rest as buttons", () => {
    render(<Sidebar sections={sections} />);
    expect(screen.getByRole("link", { name: /Users/ }).getAttribute("href")).toBe("/users");
    expect(screen.getByRole("button", { name: "Overview" }).getAttribute("type")).toBe("button");
  });

  it("marks the active item as the current page, with the active colours", () => {
    render(<Sidebar sections={sections} activeId="users" />);
    const active = screen.getByRole("link", { name: /Users/ });
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(active.classList).toContain("bg-sidebar-accent");
    expect(active.classList).toContain("text-sidebar-accent-foreground");
    const other = screen.getByRole("button", { name: "Overview" });
    expect(other.getAttribute("aria-current")).toBeNull();
    expect(other.classList).toContain("text-sidebar-foreground");
  });

  it("calls onSelect with the item's id and the click", async () => {
    const onSelect = vi.fn<(id: string, event: React.MouseEvent<HTMLElement>) => void>();
    render(<Sidebar sections={sections} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(onSelect).toHaveBeenCalledWith("settings", expect.objectContaining({ type: "click" }));
  });

  it("lets a link's navigation be handled by the caller", async () => {
    render(
      <Sidebar
        sections={sections}
        onSelect={(_id, event) => {
          event.preventDefault();
        }}
      />,
    );
    const link = screen.getByRole("link", { name: /Users/ });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
  });

  it("takes its accessible name from label", () => {
    render(<Sidebar label="Główna" sections={sections} />);
    expect(screen.getByRole("navigation", { name: "Główna" })).toBeTruthy();
  });

  it("shows icons only when collapsed, keeping each item named by its label", () => {
    render(<Sidebar sections={sections} collapsed />);
    expect(screen.getByRole("navigation").parentElement?.classList).toContain(
      "w-sidebar-collapsed",
    );
    const users = screen.getByRole("link", { name: "Users" });
    expect(users.getAttribute("title")).toBe("Users");
    expect(users.textContent).toBe("");
    expect(screen.queryByText("1284")).toBeNull();
    expect(screen.queryByText("Manage")).toBeNull();
  });
});
