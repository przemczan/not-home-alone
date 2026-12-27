import { render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TabPanel, Tabs, type TabItem } from "./Tabs.tsx";

const tabs: (string | TabItem)[] = [
  "General",
  "Security",
  { value: "email", label: "Email", disabled: true },
  { value: "providers", label: "Sign-in providers", count: 2 },
];

function Harness({ onChange }: { readonly onChange?: (value: string) => void }) {
  const [value, setValue] = useState("General");
  return (
    <>
      <Tabs
        id="settings"
        aria-label="Settings sections"
        tabs={tabs}
        value={value}
        onChange={(next) => {
          onChange?.(next);
          setValue(next);
        }}
      />
      <TabPanel tabsId="settings" value={value}>
        Panel {value}
      </TabPanel>
    </>
  );
}

const indicatorOf = (tab: HTMLElement) => tab.querySelector('[data-slot="tab-indicator"]');

/**
 * Lays the bar out `bar` px wide: a tab or a button is 100px, but "More" 60px. Of the four
 * tabs, 460px with their gaps, two then show beside either button at 340px.
 */
function layOut(bar: number) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const isBar = this.getAttribute("data-slot") === "tabs";
    const width = isBar ? bar : this.textContent === "More" ? 60 : 100;
    return DOMRect.fromRect({ width, height: 44 });
  });
}

describe("Tabs", () => {
  it("is a named tablist whose selected tab controls its panel", () => {
    render(<Harness />);
    expect(screen.getByRole("tablist", { name: "Settings sections" })).toBeTruthy();
    const selected = screen.getByRole("tab", { selected: true });
    expect(selected.textContent).toBe("General");
    expect(indicatorOf(selected)).not.toBeNull();
    expect(document.querySelectorAll('[data-slot="tab-indicator"]')).toHaveLength(1);
    const panel = screen.getByRole("tabpanel", { name: "General" });
    expect(selected.getAttribute("aria-controls")).toBe(panel.id);
    expect(panel.textContent).toBe("Panel General");
  });

  it("gives ids without spaces", () => {
    render(<Tabs id="x" tabs={["Sign-in providers"]} />);
    expect(screen.getByRole("tab").id).toBe("x-tab-Sign-in-providers");
  });

  it("selects a tab on click", async () => {
    const onChange = vi.fn<(value: string) => void>();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole("tab", { name: "Security" }));
    expect(onChange).toHaveBeenCalledWith("Security");
    expect(screen.getByRole("tabpanel").textContent).toBe("Panel Security");
    expect(indicatorOf(screen.getByRole("tab", { name: "Security" }))).not.toBeNull();
    expect(indicatorOf(screen.getByRole("tab", { name: "General" }))).toBeNull();
  });

  it("doesn't select a disabled tab", async () => {
    const onChange = vi.fn<(value: string) => void>();
    render(<Harness onChange={onChange} />);
    const email = screen.getByRole("tab", { name: "Email" });
    expect(email).toHaveProperty("disabled", true);
    await userEvent.click(email);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("has one Tab stop and moves with the arrow keys, Home and End, skipping disabled tabs", async () => {
    render(<Harness />);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "General" }));
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "Security", selected: true }),
    );
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: /Sign-in providers/, selected: true }),
    );
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(
      screen.getByRole("tab", { name: "General", selected: true }),
    );
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /Sign-in providers/ }));
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "General" }));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /Sign-in providers/ }));
    // One Tab stop: the selected tab, the rest out of the Tab order.
    expect(screen.getAllByRole("tab").map((tab) => tab.tabIndex)).toEqual([-1, -1, -1, 0]);
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("tabpanel"));
  });

  it("shows a count", () => {
    render(<Tabs tabs={tabs} />);
    expect(screen.getByRole("tab", { name: /^Sign-in providers\s?2$/ })).toBeTruthy();
  });

  it("has no aria-controls without an id", () => {
    render(<Tabs tabs={["One"]} value="One" />);
    expect(screen.getByRole("tab").hasAttribute("aria-controls")).toBe(false);
  });

  describe("link tabs", () => {
    const links: TabItem[] = [
      { value: "profile", label: "Profile", href: "/settings/profile" },
      { value: "sessions", label: "Sessions", href: "/settings/sessions" },
    ];

    it("render a navigation of links, the current one marked", () => {
      render(<Tabs aria-label="Account" tabs={links} value="sessions" />);
      expect(screen.queryByRole("tablist")).toBeNull();
      expect(screen.getByRole("navigation", { name: "Account" })).toBeTruthy();
      const current = screen.getByRole("link", { name: "Sessions" });
      expect(current.getAttribute("href")).toBe("/settings/sessions");
      expect(current.getAttribute("aria-current")).toBe("page");
      expect(indicatorOf(current)).not.toBeNull();
      expect(indicatorOf(screen.getByRole("link", { name: "Profile" }))).toBeNull();
      expect(screen.getByRole("link", { name: "Profile" }).hasAttribute("aria-current")).toBe(
        false,
      );
    });

    it("render through the router's link", () => {
      render(
        <Tabs
          tabs={links}
          value="profile"
          renderLink={({ href, children, ...rest }) => (
            <a data-router-to={href} href={href} {...rest}>
              {children}
            </a>
          )}
        />,
      );
      expect(screen.getByRole("link", { name: "Profile" }).getAttribute("data-router-to")).toBe(
        "/settings/profile",
      );
    });
  });

  describe("that don't fit", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const sections: TabItem[] = ["Modules", "Family", "Files", "Backups"].map((label) => ({
      value: label,
      label,
      href: `#${label}`,
    }));

    function Links() {
      const [current, setCurrent] = useState("Modules");
      return (
        <Tabs
          aria-label="Sections"
          tabs={sections}
          value={current}
          renderLink={({ href, children, ...rest }) => (
            <a href={href} {...rest} onClick={() => setCurrent(href.slice(1))}>
              {children}
            </a>
          )}
        />
      );
    }

    function InPage({ onChange }: { readonly onChange?: (value: string) => void }) {
      const [current, setCurrent] = useState("Backups");
      return (
        <>
          <Tabs
            id="page"
            aria-label="Sections"
            tabs={sections.map(({ value, label }) => ({ value, label }))}
            value={current}
            onChange={(next) => {
              onChange?.(next);
              setCurrent(next);
            }}
          />
          <TabPanel tabsId="page" value={current}>
            Panel {current}
          </TabPanel>
        </>
      );
    }

    it("has no More button while all fit", () => {
      layOut(460);
      render(<Links />);
      expect(screen.getAllByRole("link")).toHaveLength(4);
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("lists the rest as links in More, which then names the current one and keeps focus", async () => {
      layOut(340);
      render(<Links />);
      expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([
        "Modules",
        "Family",
      ]);
      await userEvent.click(screen.getByRole("button", { name: "More" }));
      const entries = screen.getAllByRole("menuitem");
      expect(entries.map((entry) => entry.getAttribute("href"))).toEqual(["#Files", "#Backups"]);

      await userEvent.keyboard("{End}{Enter}");
      const more = screen.getByRole("button", { name: "Backups, More" });
      expect(more.getAttribute("aria-current")).toBe("true");
      expect(indicatorOf(more)).not.toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(more));

      await userEvent.click(more);
      expect(screen.getByRole("menuitem", { name: "Backups" }).getAttribute("aria-current")).toBe(
        "page",
      );
    });

    it("leaves focus alone when a choice that didn't navigate is later opened another way", async () => {
      layOut(340);
      const { rerender } = render(<Tabs tabs={sections} value="Modules" />);
      await userEvent.click(screen.getByRole("button", { name: "More" }));
      await userEvent.click(screen.getByRole("menuitem", { name: "Backups" }));
      const more = screen.getByRole("button", { name: "More" });
      await waitFor(() => expect(document.activeElement).toBe(more));
      more.blur();
      rerender(<Tabs tabs={sections} value="Backups" />);
      expect(screen.getByRole("button", { name: "Backups, More" })).toBeTruthy();
      expect(document.activeElement).toBe(document.body);
    });

    it("moves focus to the chosen tab when it now fits in the bar", async () => {
      // Beside "Backups" only the first tab fits; beside "More", two do.
      layOut(300);
      render(<InPage />);
      await userEvent.click(screen.getByRole("button", { name: "Backups, More" }));
      await userEvent.click(screen.getByRole("menuitemradio", { name: "Family" }));
      const family = screen.getByRole("tab", { name: "Family", selected: true });
      await waitFor(() => expect(document.activeElement).toBe(family));
    });

    it("labels the panel by the button, and selects nothing as Tab passes the bar", async () => {
      layOut(340);
      const onChange = vi.fn<(value: string) => void>();
      render(<InPage onChange={onChange} />);
      expect(screen.getByRole("tabpanel", { name: "Backups" })).toBeTruthy();
      await userEvent.tab();
      expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Modules" }));
      await userEvent.tab();
      const more = screen.getByRole("button", { name: "Backups, More" });
      expect(document.activeElement).toBe(more);
      expect(screen.getByRole("tablist").contains(more)).toBe(false);
      expect(onChange).not.toHaveBeenCalled();

      await userEvent.keyboard("{Enter}");
      expect(
        screen.getByRole("menuitemradio", { name: "Backups" }).getAttribute("aria-checked"),
      ).toBe("true");
      await userEvent.click(screen.getByRole("menuitemradio", { name: "Files" }));
      expect(onChange).toHaveBeenCalledExactlyOnceWith("Files");
      expect(screen.getByRole("tabpanel", { name: "Files" })).toBeTruthy();
    });
  });
});
