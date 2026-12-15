import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReactionChips, type ReactionChip } from "./ReactionChips.tsx";

const chips: readonly ReactionChip[] = [
  { emoji: "👍", count: 2, pressed: true, label: "Thumbs up: you and Tom", tooltip: "You, Tom" },
  { emoji: "❤️", count: 1, pressed: false, label: "Red heart: Anna", tooltip: "Anna" },
];

function renderChips(props: { disabled?: boolean } = {}) {
  const onToggle = vi.fn<(emoji: string) => void>();
  render(
    <ReactionChips
      label="Reactions"
      chips={chips}
      onToggle={onToggle}
      add={<button type="button">Add reaction</button>}
      {...props}
    />,
  );
  return { onToggle };
}

describe("ReactionChips", () => {
  it("shows a named group of chips, each an emoji and its count, then the add control", () => {
    renderChips();
    const group = screen.getByRole("group", { name: "Reactions" });
    const buttons = Array.from(group.querySelectorAll("button"));
    expect(
      buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual(["Thumbs up: you and Tom", "Red heart: Anna", "Add reaction"]);
    const thumbs = screen.getByRole("button", { name: "Thumbs up: you and Tom" });
    expect(thumbs.textContent).toBe("👍2");
    // Emoji are plain text: no image or icon font (decision 0009).
    expect(group.querySelector("img")).toBeNull();
  });

  it("shows the viewer's own reactions pressed, in the accent, the rest neutral", () => {
    renderChips();
    const thumbs = screen.getByRole("button", { name: "Thumbs up: you and Tom" });
    const heart = screen.getByRole("button", { name: "Red heart: Anna" });
    expect(thumbs.getAttribute("aria-pressed")).toBe("true");
    expect(heart.getAttribute("aria-pressed")).toBe("false");
    expect(thumbs.classList).toContain("border-indicator");
    expect(heart.classList).toContain("border-border");
    for (const chip of [thumbs, heart]) expect(chip.className).not.toMatch(/member-/);
  });

  it("toggles on a click, and on Enter and Space", async () => {
    const { onToggle } = renderChips();
    await userEvent.click(screen.getByRole("button", { name: "Red heart: Anna" }));
    expect(onToggle).toHaveBeenLastCalledWith("❤️");
    screen.getByRole("button", { name: "Thumbs up: you and Tom" }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onToggle).toHaveBeenCalledTimes(3);
    expect(onToggle).toHaveBeenLastCalledWith("👍");
  });

  it("names who reacted in a tooltip", async () => {
    renderChips();
    await userEvent.hover(screen.getByRole("button", { name: "Thumbs up: you and Tom" }));
    expect((await screen.findByRole("tooltip")).textContent).toBe("You, Tom");
  });

  it("shows the chips read-only when disabled, still focusable", async () => {
    const { onToggle } = renderChips({ disabled: true });
    const heart = screen.getByRole("button", { name: "Red heart: Anna" });
    expect(heart.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(heart);
    heart.focus();
    expect(document.activeElement).toBe(heart);
    await userEvent.keyboard("{Enter}");
    expect(onToggle).not.toHaveBeenCalled();
  });
});
