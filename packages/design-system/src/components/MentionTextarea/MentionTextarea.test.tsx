import { fireEvent, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createRef, useState } from "react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";
import type { MentionSegment } from "../MentionInput/mention-ranges.ts";
import {
  emptyMentionValue,
  mentionValueFromSegments,
  mentionValueToSegments,
  type MentionValue,
} from "./mention-value.ts";
import {
  MentionTextarea,
  type MentionCandidate,
  type MentionListPlacement,
} from "./MentionTextarea.tsx";

const members: readonly MentionCandidate[] = [
  { memberId: "m_ann", name: "Ann Lee", color: "teal" },
  { memberId: "m_zoe", name: "Zoë Kowalska", color: "violet" },
  { memberId: "m_bo", name: "Bo Andersen" },
];

type KeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;

/** A MentionTextarea whose value a parent keeps, as a chat composer would. */
function Harness({
  initial = emptyMentionValue,
  onKeyDown,
  onValue,
  textareaRef,
  listPlacement,
}: {
  readonly initial?: MentionValue;
  readonly onKeyDown?: KeyDown;
  readonly onValue?: (value: MentionValue) => void;
  readonly textareaRef?: React.Ref<HTMLTextAreaElement>;
  readonly listPlacement?: MentionListPlacement;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <MentionTextarea
        aria-label="Message"
        listLabel="Members"
        value={value}
        onValueChange={(next) => {
          setValue(next);
          onValue?.(next);
        }}
        candidates={members}
        {...(onKeyDown === undefined ? {} : { onKeyDown })}
        {...(textareaRef === undefined ? {} : { ref: textareaRef })}
        {...(listPlacement === undefined ? {} : { listPlacement })}
      />
      <button type="button" onClick={() => setValue(emptyMentionValue)}>
        Clear
      </button>
    </>
  );
}

const textarea = () => screen.getByRole<HTMLTextAreaElement>("combobox", { name: "Message" });
const optionNames = () =>
  screen
    .getAllByRole("option")
    .map((option) => option.querySelector(".truncate")?.textContent ?? "");

describe("MentionTextarea", () => {
  it("is a textarea combobox controlling a listbox named by listLabel, closed at first", () => {
    const ref = createRef<HTMLTextAreaElement>();
    render(<Harness textareaRef={ref} />);
    expect(ref.current).toBe(textarea());
    expect(textarea().getAttribute("aria-expanded")).toBe("false");
    const listbox = screen.getByRole("listbox", { hidden: true });
    expect(listbox.getAttribute("aria-label")).toBe("Members");
    expect(textarea().getAttribute("aria-controls")).toBe(listbox.id);
  });

  it("lists matching members with their avatars after @, and moves with the arrows, wrapping", async () => {
    render(<Harness />);
    await userEvent.type(textarea(), "Hi @");
    expect(optionNames()).toEqual(["Ann Lee", "Zoë Kowalska", "Bo Andersen"]);
    expect(screen.getAllByRole("option")[0]?.querySelector(".rounded-full")).not.toBeNull();
    const [ann, zoe, bo] = screen.getAllByRole("option");
    expect(textarea().getAttribute("aria-activedescendant")).toBe(ann?.id);
    await userEvent.keyboard("{ArrowUp}");
    expect(textarea().getAttribute("aria-activedescendant")).toBe(bo?.id);
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(textarea().getAttribute("aria-activedescendant")).toBe(zoe?.id);
    await userEvent.type(textarea(), "zo");
    expect(optionNames()).toEqual(["Zoë Kowalska"]);
  });

  it("opens the list under the textarea, or above it when asked", async () => {
    const { unmount } = render(<Harness />);
    await userEvent.type(textarea(), "@");
    const below = screen.getByRole("listbox").classList;
    expect([below.contains("top-full"), below.contains("bottom-full")]).toEqual([true, false]);
    unmount();
    render(<Harness listPlacement="above" />);
    await userEvent.type(textarea(), "@");
    const above = screen.getByRole("listbox").classList;
    expect([above.contains("top-full"), above.contains("bottom-full")]).toEqual([false, true]);
    expect(above.contains("mb-1")).toBe(true);
  });

  it("picks with Enter, putting @Name and a space in the text as a mention", async () => {
    const onValue = vi.fn<(value: MentionValue) => void>();
    const onKeyDown = vi.fn<KeyDown>();
    render(<Harness onValue={onValue} onKeyDown={onKeyDown} />);
    await userEvent.type(textarea(), "Hi @an");
    onKeyDown.mockClear();
    await userEvent.keyboard("{Enter}");
    expect(textarea().value).toBe("Hi @Ann Lee ");
    expect(textarea().selectionEnd).toBe("Hi @Ann Lee ".length);
    expect(textarea().getAttribute("aria-expanded")).toBe("false");
    expect(onValue).toHaveBeenLastCalledWith({
      text: "Hi @Ann Lee ",
      mentions: [{ start: 3, end: 11, memberId: "m_ann" }],
    });
    // The list took the Enter: the caller never saw it.
    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it("picks with Tab, keeping focus in the textarea", async () => {
    render(<Harness />);
    await userEvent.type(textarea(), "@");
    await userEvent.keyboard("{ArrowDown}{Tab}");
    expect(textarea().value).toBe("@Zoë Kowalska ");
    expect(document.activeElement).toBe(textarea());
  });

  it("closes the list only on Escape, which the caller doesn't get while it is open", async () => {
    const onKeyDown = vi.fn<KeyDown>();
    const outer = vi.fn<() => void>();
    render(
      <div onKeyDown={outer}>
        <Harness onKeyDown={onKeyDown} />
      </div>,
    );
    await userEvent.type(textarea(), "@");
    onKeyDown.mockClear();
    outer.mockClear();
    await userEvent.keyboard("{Escape}");
    expect(textarea().getAttribute("aria-expanded")).toBe("false");
    expect(onKeyDown).not.toHaveBeenCalled();
    expect(outer).not.toHaveBeenCalled();
    // Closed: the next Escape, and Enter, are the caller's.
    await userEvent.keyboard("{Escape}{Enter}");
    expect(onKeyDown.mock.calls.map(([event]) => event.key)).toEqual(["Escape", "Enter"]);
  });

  it("gives every key to the caller while closed, and Ctrl+Enter even while open", async () => {
    const onKeyDown = vi.fn<KeyDown>();
    render(<Harness onKeyDown={onKeyDown} />);
    await userEvent.type(textarea(), "ab");
    expect(onKeyDown.mock.calls.map(([event]) => event.key)).toEqual(["a", "b"]);
    await userEvent.type(textarea(), " @");
    onKeyDown.mockClear();
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(onKeyDown.mock.calls.map(([event]) => event.key)).toContain("Enter");
    expect(textarea().value).toBe("ab @");
  });

  it("leaves Shift+Tab and an IME composing a word to the caller while open", async () => {
    const onKeyDown = vi.fn<KeyDown>();
    const onValue = vi.fn<(value: MentionValue) => void>();
    render(<Harness onKeyDown={onKeyDown} onValue={onValue} />);
    await userEvent.type(textarea(), "@");
    expect(textarea().getAttribute("aria-expanded")).toBe("true");
    onKeyDown.mockClear();
    onValue.mockClear();
    fireEvent.keyDown(textarea(), { key: "Enter", isComposing: true });
    fireEvent.keyDown(textarea(), { key: "ArrowDown", isComposing: true });
    fireEvent.keyDown(textarea(), { key: "Tab", shiftKey: true });
    expect(onKeyDown).toHaveBeenCalledTimes(3);
    expect(onValue).not.toHaveBeenCalled();
    expect(textarea().value).toBe("@");
  });

  it("shows the value the caller sets, and closes the list when it does", async () => {
    render(
      <Harness
        initial={mentionValueFromSegments(
          [
            { kind: "text", text: "Ask " },
            { kind: "mention", memberId: "m_bo" },
          ],
          (id) => members.find((member) => member.memberId === id)?.name ?? "?",
        )}
      />,
    );
    expect(textarea().value).toBe("Ask @Bo Andersen");
    await userEvent.type(textarea(), " @");
    expect(textarea().getAttribute("aria-expanded")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(textarea().value).toBe("");
    expect(textarea().getAttribute("aria-expanded")).toBe("false");
  });

  it("turns an edited mention back into plain text", async () => {
    const onValue = vi.fn<(value: MentionValue) => void>();
    render(<Harness onValue={onValue} />);
    await userEvent.type(textarea(), "@bo{Enter}");
    await userEvent.type(textarea(), "{Backspace}{Backspace}");
    expect(onValue).toHaveBeenLastCalledWith({ text: "@Bo Anderse", mentions: [] });
  });
});

describe("mention values", () => {
  const names: Record<string, string> = { m_ann: "Ann Lee", m_bo: "Bo" };
  const nameOf = (id: string) => names[id] ?? "Unknown";

  it("builds a value from segments, each mention as @Name", () => {
    expect(
      mentionValueFromSegments(
        [
          { kind: "mention", memberId: "m_ann" },
          { kind: "text", text: " and " },
          { kind: "mention", memberId: "m_bo" },
          { kind: "text", text: "\nhi" },
        ],
        nameOf,
      ),
    ).toEqual({
      text: "@Ann Lee and @Bo\nhi",
      mentions: [
        { start: 0, end: 8, memberId: "m_ann" },
        { start: 13, end: 16, memberId: "m_bo" },
      ],
    });
  });

  it("round-trips segments", () => {
    const segments: MentionSegment[] = [
      { kind: "text", text: "Ask " },
      { kind: "mention", memberId: "m_ann" },
      { kind: "mention", memberId: "m_bo" },
      { kind: "text", text: " today" },
    ];
    expect(mentionValueToSegments(mentionValueFromSegments(segments, nameOf))).toEqual(segments);
    expect(mentionValueToSegments(emptyMentionValue)).toEqual([]);
  });
});
