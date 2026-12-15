import { render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dialog } from "../Dialog/index.ts";
import {
  ReactionPicker,
  type ReactionOption,
  type ReactionOptionGroup,
  type ReactionPickerProps,
} from "./ReactionPicker.tsx";

const quick: readonly ReactionOption[] = [
  { emoji: "👍", name: "Thumbs up" },
  { emoji: "❤️", name: "Red heart" },
  { emoji: "😂", name: "Face with tears of joy" },
  { emoji: "😮", name: "Face with open mouth" },
  { emoji: "😢", name: "Crying face" },
  { emoji: "🙏", name: "Folded hands" },
];
const groups: readonly ReactionOptionGroup[] = [
  {
    label: "Smileys",
    options: [
      { emoji: "😀", name: "Grinning face" },
      { emoji: "😍", name: "Smiling face with heart-eyes" },
    ],
  },
  { label: "Food", options: [{ emoji: "🍕", name: "Pizza" }] },
];

function renderPicker(props: Partial<ReactionPickerProps> = {}) {
  const onPick = vi.fn<(emoji: string) => void>();
  render(
    <>
      <ReactionPicker
        triggerLabel="Add reaction"
        title="Reactions"
        moreLabel="More reactions"
        quick={quick}
        groups={groups}
        selected={new Set(["❤️"])}
        onPick={onPick}
        presentation="popover"
        {...props}
      />
      <button type="button">Elsewhere</button>
    </>,
  );
  return { onPick };
}

/** A popover picker, disabled or not, to render again as `disabled` changes. */
const pickerWith = (disabled: boolean) => (
  <ReactionPicker
    triggerLabel="Add reaction"
    title="Reactions"
    moreLabel="More reactions"
    quick={quick}
    groups={groups}
    selected={new Set()}
    onPick={vi.fn<(emoji: string) => void>()}
    presentation="popover"
    disabled={disabled}
  />
);

const trigger = () => screen.getByRole("button", { name: "Add reaction" });

/** A matchMedia stand-in that matches every query, or none. */
const matching = (wide: boolean) => (query: string) =>
  Object.assign(new EventTarget(), { matches: wide, media: query });

// Vaul reads `(display-mode: standalone)` as the drawer opens; jsdom has no matchMedia.
beforeEach(() => {
  vi.stubGlobal("matchMedia", matching(false));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ReactionPicker", () => {
  it("opens a popover of the six quick emoji and a more button, the first focused", async () => {
    renderPicker();
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    expect(trigger().getAttribute("aria-haspopup")).toBe("dialog");
    const dialog = screen.getByRole("dialog", { name: "Reactions" });
    expect(trigger().getAttribute("aria-controls")).toBe(dialog.id);
    const buttons = within(dialog).getAllByRole("button");
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      ...quick.map((option) => option.name),
      "More reactions",
    ]);
    expect(buttons[0]?.textContent).toBe("👍");
    expect(document.activeElement).toBe(buttons[0]);
    // Emoji are plain text: no images (decision 0009).
    expect(dialog.querySelector("img")).toBeNull();
  });

  it("shows the viewer's own emoji pressed", async () => {
    renderPicker();
    await userEvent.click(trigger());
    expect(screen.getByRole("button", { name: "Red heart" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "Thumbs up" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
  });

  it("picks a quick emoji, then closes and gives focus back to the trigger", async () => {
    const { onPick } = renderPicker();
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("button", { name: "Folded hands" }));
    expect(onPick).toHaveBeenCalledWith("🙏");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("shows the fuller set by group after more reactions", async () => {
    const { onPick } = renderPicker();
    await userEvent.click(trigger());
    const more = screen.getByRole("button", { name: "More reactions" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("heading", { name: "Smileys" })).toBeNull();
    await userEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    const smileys = screen.getByRole("region", { name: "Smileys" });
    expect(
      within(smileys)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Grinning face", "Smiling face with heart-eyes"]);
    expect(screen.getByRole("heading", { name: "Food" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Pizza" }));
    expect(onPick).toHaveBeenCalledWith("🍕");
  });

  it("moves between the emoji with the arrow keys, wrapping", async () => {
    renderPicker();
    await userEvent.click(trigger());
    await userEvent.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Folded hands" }));
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Red heart" }));
    await userEvent.keyboard("{Enter}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes on Escape, giving focus back to the trigger, and on a click outside", async () => {
    const { onPick } = renderPicker();
    await userEvent.click(trigger());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("keeps Tab inside, wrapping from the last button to the first emoji", async () => {
    renderPicker();
    await userEvent.click(trigger());
    screen.getByRole("button", { name: "More reactions" }).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Thumbs up" }));
  });

  it("takes Escape before a Dialog it sits in", async () => {
    const onClose = vi.fn<() => void>();
    render(
      <Dialog open title="Message" onClose={onClose}>
        <ReactionPicker
          triggerLabel="Add reaction"
          title="Reactions"
          moreLabel="More reactions"
          quick={quick}
          groups={groups}
          onPick={() => undefined}
          presentation="popover"
        />
      </Dialog>,
    );
    await userEvent.click(trigger());
    expect(screen.getByRole("dialog", { name: "Reactions" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Reactions" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Message" })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("opens in a bottom drawer titled by title, which Escape closes", async () => {
    const { onPick } = renderPicker({ presentation: "drawer" });
    await userEvent.click(trigger());
    const drawer = screen.getByRole("dialog", { name: "Reactions" });
    expect(drawer.hasAttribute("data-vaul-drawer")).toBe(true);
    expect(drawer.getAttribute("data-vaul-drawer-direction")).toBe("bottom");
    expect(document.activeElement).toBe(within(drawer).getByRole("button", { name: "Thumbs up" }));
    await userEvent.click(within(drawer).getByRole("button", { name: "More reactions" }));
    expect(within(drawer).getByRole("heading", { name: "Smileys" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole("button", { name: "Thumbs up" }));
    expect(onPick).toHaveBeenCalledWith("👍");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("is a drawer on a phone and a popover from md up, when not told", async () => {
    vi.stubGlobal("matchMedia", matching(false));
    const picker = (
      <ReactionPicker
        triggerLabel="Add reaction"
        title="Reactions"
        moreLabel="More reactions"
        quick={quick}
        groups={groups}
        onPick={() => undefined}
      />
    );
    const { unmount } = render(picker);
    await userEvent.click(trigger());
    expect(screen.getByRole("dialog", { name: "Reactions" }).hasAttribute("data-vaul-drawer")).toBe(
      true,
    );
    unmount();
    vi.stubGlobal("matchMedia", matching(true));
    render(picker);
    await userEvent.click(trigger());
    expect(screen.getByRole("dialog", { name: "Reactions" }).hasAttribute("data-vaul-drawer")).toBe(
      false,
    );
  });

  it("doesn't open when disabled", async () => {
    renderPicker({ disabled: true });
    expect(trigger()).toHaveProperty("disabled", true);
    await userEvent.click(trigger());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes when disabled, and stays closed once enabled again", async () => {
    const { rerender } = render(pickerWith(false));
    await userEvent.click(trigger());
    expect(trigger().getAttribute("aria-expanded")).toBe("true");
    rerender(pickerWith(true));
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    rerender(pickerWith(false));
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
  });

  it("shows inline, with no trigger, and stays as it is once an emoji is picked", async () => {
    const user = userEvent.setup();
    const { onPick } = renderPicker({ presentation: "inline" });

    expect(screen.queryByRole("button", { name: "Add reaction" })).toBeNull();
    const group = screen.getByRole("group", { name: "Reactions" });
    await user.click(within(group).getByRole("button", { name: "More reactions" }));
    await user.click(within(group).getByRole("button", { name: "Pizza" }));

    expect(onPick).toHaveBeenCalledWith("🍕");
    expect(screen.queryByRole("group", { name: "Reactions" })).not.toBeNull();
  });
});
