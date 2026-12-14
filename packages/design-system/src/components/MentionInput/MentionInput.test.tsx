import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { MentionSegment } from "./mention-ranges.ts";
import { MentionInput, type MentionCandidate, type MentionInputProps } from "./MentionInput.tsx";

const members: readonly MentionCandidate[] = [
  { memberId: "m_ann", name: "Ann Lee", color: "teal" },
  { memberId: "m_zoe", name: "Zoë Kowalska", color: "violet" },
  { memberId: "m_bo", name: "Bo Andersen" },
];

type Submit = (segments: MentionSegment[]) => Promise<unknown>;

/** A MentionInput whose `onSubmit` resolves at once, unless the test gives its own. */
function renderInput(props: Partial<MentionInputProps> = {}) {
  const onSubmit = vi.fn<Submit>(() => Promise.resolve());
  render(
    <MentionInput
      label="Comment"
      submitLabel="Send comment"
      candidates={members}
      onSubmit={onSubmit}
      {...props}
    />,
  );
  return { onSubmit };
}

const textarea = () => screen.getByRole<HTMLTextAreaElement>("combobox", { name: "Comment" });
const sendButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Send comment" });
/** The options' names: the avatar's initials beside each name are hidden from them. */
const optionNames = () =>
  screen
    .getAllByRole("option")
    .map((option) => option.querySelector(".truncate")?.textContent ?? "");

describe("MentionInput", () => {
  it("is a textarea combobox named by its label, controlling a listbox, closed at first", () => {
    renderInput({ placeholder: "Write a comment", maxLength: 2000 });
    expect(textarea().tagName).toBe("TEXTAREA");
    expect(textarea().getAttribute("aria-expanded")).toBe("false");
    expect(textarea().getAttribute("aria-autocomplete")).toBe("list");
    expect(textarea().getAttribute("aria-controls")).toBe(
      screen.getByRole("listbox", { hidden: true }).id,
    );
    expect(textarea().placeholder).toBe("Write a comment");
    expect(textarea().maxLength).toBe(2000);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("lists the members matching what follows @, whatever the case and accents", async () => {
    renderInput();
    await userEvent.type(textarea(), "Hi @");
    expect(textarea().getAttribute("aria-expanded")).toBe("true");
    expect(optionNames()).toEqual(["Ann Lee", "Zoë Kowalska", "Bo Andersen"]);
    await userEvent.type(textarea(), "zoe");
    expect(optionNames()).toEqual(["Zoë Kowalska"]);
    await userEvent.clear(textarea());
    await userEvent.type(textarea(), "@AN");
    // "Ann Lee" by its first word, "Bo Andersen" by its second.
    expect(optionNames()).toEqual(["Ann Lee", "Bo Andersen"]);
  });

  it("opens only for an @ at the start or after whitespace", async () => {
    renderInput();
    await userEvent.type(textarea(), "ann@home");
    expect(textarea().getAttribute("aria-expanded")).toBe("false");
  });

  it("moves with the arrow keys, wrapping, and chooses with Enter", async () => {
    renderInput();
    await userEvent.type(textarea(), "@");
    const [ann, zoe, bo] = screen.getAllByRole("option");
    expect(textarea().getAttribute("aria-activedescendant")).toBe(ann?.id);
    await userEvent.keyboard("{ArrowUp}");
    expect(textarea().getAttribute("aria-activedescendant")).toBe(bo?.id);
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(textarea().getAttribute("aria-activedescendant")).toBe(zoe?.id);
    expect(zoe?.getAttribute("aria-selected")).toBe("true");
    await userEvent.keyboard("{Enter}");
    expect(textarea().value).toBe("@Zoë Kowalska ");
    expect(textarea().selectionStart).toBe(14);
    expect(textarea().getAttribute("aria-expanded")).toBe("false");
  });

  it("chooses with Tab and with a click, keeping focus in the textarea", async () => {
    renderInput();
    await userEvent.type(textarea(), "@bo");
    await userEvent.tab();
    expect(textarea().value).toBe("@Bo Andersen ");
    expect(document.activeElement).toBe(textarea());
    await userEvent.type(textarea(), "and @an");
    await userEvent.click(screen.getByRole("option", { name: "Ann Lee" }));
    expect(textarea().value).toBe("@Bo Andersen and @Ann Lee ");
    expect(document.activeElement).toBe(textarea());
  });

  it("closes on Escape without changing the text, and Enter is then a new line", async () => {
    renderInput();
    await userEvent.type(textarea(), "@an");
    await userEvent.keyboard("{Escape}");
    expect(textarea().getAttribute("aria-expanded")).toBe("false");
    await userEvent.keyboard("{Enter}x");
    expect(textarea().value).toBe("@an\nx");
  });

  it("sends the text and its mentions as segments, then clears", async () => {
    const { onSubmit } = renderInput();
    await userEvent.type(textarea(), "Can @zo");
    await userEvent.keyboard("{Enter}");
    await userEvent.type(textarea(), "take this?{Enter}Thanks");
    await userEvent.click(sendButton());
    expect(onSubmit).toHaveBeenCalledWith([
      { kind: "text", text: "Can " },
      { kind: "mention", memberId: "m_zoe" },
      { kind: "text", text: " take this?\nThanks" },
    ]);
    expect(textarea().value).toBe("");
    // The cleared input has no mentions left over.
    await userEvent.type(textarea(), "Plain");
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(onSubmit).toHaveBeenLastCalledWith([{ kind: "text", text: "Plain" }]);
  });

  it("turns a mention back into text when its name is edited", async () => {
    const { onSubmit } = renderInput();
    await userEvent.type(textarea(), "@an");
    await userEvent.keyboard("{Enter}");
    // Deletes the space after the name, then the name's last letter.
    await userEvent.keyboard("{Backspace}{Backspace}");
    expect(textarea().value).toBe("@Ann Le");
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    expect(onSubmit).toHaveBeenCalledWith([{ kind: "text", text: "@Ann Le" }]);
  });

  it("keeps a mention when text is typed before it", async () => {
    const { onSubmit } = renderInput();
    await userEvent.type(textarea(), "@an");
    await userEvent.keyboard("{Enter}");
    await userEvent.type(textarea(), "Hi ", { initialSelectionStart: 0, initialSelectionEnd: 0 });
    expect(textarea().value).toBe("Hi @Ann Lee ");
    await userEvent.click(sendButton());
    expect(onSubmit).toHaveBeenCalledWith([
      { kind: "text", text: "Hi " },
      { kind: "mention", memberId: "m_ann" },
    ]);
  });

  it("keeps the text when sending fails", async () => {
    const onSubmit = vi.fn<Submit>(() => Promise.reject(new Error("offline")));
    renderInput({ onSubmit, error: "Couldn't send. Try again." });
    await userEvent.type(textarea(), "Hello");
    await userEvent.click(sendButton());
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(textarea().value).toBe("Hello");
    expect(sendButton().disabled).toBe(false);
    expect(textarea().getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Couldn't send. Try again.").id).toBe(
      textarea().getAttribute("aria-describedby"),
    );
  });

  it("disables sending for empty or whitespace-only text, and while disabled or submitting", async () => {
    const { onSubmit } = renderInput();
    expect(sendButton().disabled).toBe(true);
    await userEvent.type(textarea(), "  {Enter} ");
    expect(sendButton().disabled).toBe(true);
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.type(textarea(), "x");
    expect(sendButton().disabled).toBe(false);
  });

  it("is disabled, and busy while submitting", () => {
    const { rerender } = render(
      <MentionInput
        label="Comment"
        submitLabel="Send comment"
        candidates={members}
        onSubmit={() => Promise.resolve()}
        disabled
      />,
    );
    expect(textarea().disabled).toBe(true);
    expect(sendButton().disabled).toBe(true);
    rerender(
      <MentionInput
        label="Comment"
        submitLabel="Send comment"
        candidates={members}
        onSubmit={() => Promise.resolve()}
        submitting
      />,
    );
    expect(sendButton().getAttribute("aria-busy")).toBe("true");
    expect(textarea().readOnly).toBe(true);
  });
});
