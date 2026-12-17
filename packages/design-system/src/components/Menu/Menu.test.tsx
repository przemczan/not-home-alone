import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useEffect, useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Menu, type MenuItem, type MenuProps } from "./Menu.tsx";

function renderMenu(props: Partial<MenuProps> = {}) {
  const onEdit = vi.fn<() => void>();
  const onDelete = vi.fn<() => void>();
  const onArchive = vi.fn<() => void>();
  const items: MenuItem[] = [
    { heading: "Row" },
    { label: "Edit", onSelect: onEdit, shortcut: "E" },
    { label: "Duplicate" },
    { label: "Archive", disabled: true, onSelect: onArchive },
    { divider: true },
    { label: "Delete", danger: true, onSelect: onDelete },
  ];
  const view = render(
    <>
      <Menu trigger={<button type="button">Actions</button>} items={items} {...props} />
      <button type="button">Outside</button>
    </>,
  );
  return {
    ...view,
    onEdit,
    onDelete,
    onArchive,
    trigger: screen.getByRole("button", { name: "Actions" }),
  };
}

/** A menu whose "Reply" focuses a composer, as the chat's message menu does, from an effect. */
function WithComposer() {
  const [replying, setReplying] = useState(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (replying) composer.current?.focus();
  }, [replying]);
  return (
    <>
      <Menu
        trigger={<button type="button">Message actions</button>}
        items={[{ label: "Reply", onSelect: () => setReplying(true) }]}
      />
      <textarea aria-label="Message" ref={composer} />
    </>
  );
}

const queryMenu = () => screen.queryByRole("menu");
const menu = () => screen.getByRole("menu");
const item = (name: string | RegExp) => screen.getByRole("menuitem", { name });

describe("Menu", () => {
  it("wires the trigger to a closed menu", () => {
    const { trigger } = renderMenu();
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(queryMenu()).toBeNull();
  });

  it("opens on click, portalled into the body, named by its trigger, and focuses the menu", async () => {
    const { trigger, container } = renderMenu();
    await userEvent.click(trigger);
    expect(screen.getByRole("menu", { name: "Actions" })).toBe(menu());
    expect(container.contains(menu())).toBe(false);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-controls")).toBe(menu().id);
    expect(screen.getAllByRole("menuitem").map((element) => element.textContent)).toEqual([
      "EditE",
      "Duplicate",
      "Archive",
      "Delete",
    ]);
    expect(screen.getByRole("separator")).toBeTruthy();
    expect(menu().contains(document.activeElement)).toBe(true);
  });

  it.each(["{Enter}", " ", "{ArrowDown}"])("opens from the keyboard with %s", async (key) => {
    const { trigger } = renderMenu();
    trigger.focus();
    await userEvent.keyboard(key);
    expect(menu()).toBeTruthy();
    expect(document.activeElement).toBe(item(/^Edit/));
  });

  it("moves with the arrow keys, skipping disabled items and wrapping, and jumps with Home/End", async () => {
    const { trigger } = renderMenu();
    trigger.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item(/^Edit/));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item("Duplicate"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item("Delete"));
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item(/^Edit/));
    await userEvent.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(item("Delete"));
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(item(/^Edit/));
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(item("Delete"));
  });

  it("closes on Escape and gives focus back to the trigger", async () => {
    const { trigger } = renderMenu();
    await userEvent.click(trigger);
    await userEvent.keyboard("{Escape}");
    expect(queryMenu()).toBeNull();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });

  it("calls the item's handler on selection, closes and refocuses the trigger", async () => {
    const { trigger, onEdit, onDelete } = renderMenu();
    trigger.focus();
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{Enter}");
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(queryMenu()).toBeNull();
    expect(document.activeElement).toBe(trigger);

    await userEvent.click(trigger);
    await userEvent.click(item("Delete"));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(queryMenu()).toBeNull();
  });

  it("leaves focus where the chosen item moved it", async () => {
    render(<WithComposer />);
    await userEvent.click(screen.getByRole("button", { name: "Message actions" }));
    await userEvent.click(item("Reply"));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Message" }));
  });

  it("does not select a disabled item", async () => {
    const { trigger, onArchive } = renderMenu();
    await userEvent.click(trigger);
    const archive = item("Archive");
    expect(archive.getAttribute("aria-disabled")).toBe("true");
    expect(archive.hasAttribute("data-disabled")).toBe(true);
    expect(archive.classList).toContain("data-disabled:opacity-50");
    await userEvent.click(archive);
    expect(onArchive).not.toHaveBeenCalled();
    expect(menu()).toBeTruthy();
  });

  it("closes on a click outside and on a second trigger press", async () => {
    const { trigger } = renderMenu();
    await userEvent.click(trigger);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Outside" }));
    expect(queryMenu()).toBeNull();
    await user.click(trigger);
    expect(menu()).toBeTruthy();
    await user.click(trigger);
    expect(queryMenu()).toBeNull();
  });

  it("styles its panel and items: concentric corners, pointer, highlight fills, danger", async () => {
    const { trigger } = renderMenu({ width: 240 });
    await userEvent.click(trigger);
    expect(menu().classList).toContain("rounded-lg");
    expect(menu().classList).toContain("p-1");
    expect(menu().classList).toContain("shadow-md");
    expect(menu().style.getPropertyValue("--nha-menu-w")).toBe("240px");
    const edit = item(/^Edit/);
    expect(edit.classList).toContain("rounded-md");
    expect(edit.classList).toContain("cursor-pointer");
    expect(edit.classList).toContain("focus-visible:outline-none");
    expect(edit.classList).toContain("text-foreground");
    expect(edit.classList).toContain("data-highlighted:bg-accent");
    expect(item("Delete").classList).toContain("text-destructive-text");
  });

  it("follows a controlled open prop and reports changes", async () => {
    const onOpenChange = vi.fn<(open: boolean) => void>();
    renderMenu({ open: true, onOpenChange });
    expect(menu()).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(menu()).toBeTruthy();
  });

  it("gives a text trigger a button", async () => {
    render(<Menu trigger="Sort" items={[{ label: "By name" }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Sort" }));
    expect(item("By name")).toBeTruthy();
  });

  it("shows a group of choices as radio items, the current one checked", async () => {
    const onDark = vi.fn<() => void>();
    render(
      <Menu
        trigger={<button type="button">Account</button>}
        items={[
          { heading: "Theme" },
          { label: "Auto", checked: true },
          { label: "Dark", checked: false, onSelect: onDark },
          { divider: true },
          { label: "Sign out" },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByRole("menuitemradio", { name: "Auto" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    const dark = screen.getByRole("menuitemradio", { name: "Dark" });
    expect(dark.getAttribute("aria-checked")).toBe("false");
    expect(item("Sign out")).toBeTruthy();
    await userEvent.click(dark);
    expect(onDark).toHaveBeenCalledTimes(1);
  });
});
