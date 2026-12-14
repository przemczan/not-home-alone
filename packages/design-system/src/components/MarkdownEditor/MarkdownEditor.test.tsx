import { Editor } from "@tiptap/core";
import { act, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { isAllowedLinkAddress, markdownExtensions } from "./extensions.ts";
import { englishMarkdownEditorLabels } from "./labels.ts";
import { MarkdownEditor, type MarkdownEditorProps } from "./MarkdownEditor.tsx";

/** A MarkdownEditor holding its value, as a screen does; `onChange` sees each emitted value. */
function ControlledEditor({
  initial,
  onChange,
  ...rest
}: Omit<MarkdownEditorProps, "value" | "onChange"> & {
  initial: string;
  onChange?: (markdown: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <MarkdownEditor
      label="Text"
      {...rest}
      value={value}
      onChange={(markdown) => {
        setValue(markdown);
        onChange?.(markdown);
      }}
    />
  );
}

function editable(): HTMLElement {
  return screen.getByRole("textbox", { name: "Text" });
}

/** Focuses the editable and selects all its text, as Ctrl+A does. */
async function selectAll(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  act(() => {
    editable().focus();
  });
  await user.keyboard("{Control>}a{/Control}");
}

/** The Markdown an editor with the extension set gives back for `markdown`. */
function roundTrip(markdown: string): string {
  const editor = new Editor({
    extensions: markdownExtensions(),
    content: markdown,
    contentType: "markdown",
    injectCSS: false,
  });
  const result = editor.getMarkdown();
  editor.destroy();
  return result;
}

async function openLinkDialog(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  await user.click(screen.getByRole("button", { name: "Link" }));
  return screen.getByRole("dialog", { name: "Link" });
}

describe("the Markdown extension set", () => {
  it.each([
    ["a heading", "# Shopping\n\n## This week\n\n### Monday"],
    ["bold", "Buy **milk** today"],
    ["italic", "Buy *bread* today"],
    ["a bulleted list", "- milk\n- bread"],
    ["a numbered list", "1. wash\n2. dry"],
    ["a quote", "> Back by six"],
    ["a link", "See [the plan](https://example.invalid/plan) and [home](/home)"],
  ])("round-trips %s unchanged", (_name, markdown) => {
    expect(roundTrip(markdown)).toBe(markdown);
  });

  it("has no code, strike, table or task list to make", () => {
    const editor = new Editor({ extensions: markdownExtensions(), injectCSS: false });
    const { nodes, marks } = editor.schema;
    expect(Object.keys(nodes).toSorted()).toEqual(
      [
        "blockquote",
        "bulletList",
        "doc",
        "hardBreak",
        "heading",
        "listItem",
        "orderedList",
        "paragraph",
        "text",
      ].toSorted(),
    );
    expect(Object.keys(marks).toSorted()).toEqual(["bold", "italic", "link"]);
    editor.destroy();
  });

  it("refuses a javascript: link from Markdown", () => {
    const editor = new Editor({
      extensions: markdownExtensions(),
      content: "[click](javascript:alert(1))",
      contentType: "markdown",
      injectCSS: false,
    });
    expect(editor.view.dom.querySelector("a")?.getAttribute("href")).toBe("");
    editor.destroy();
  });

  it.each([
    ["https://example.invalid", true],
    ["http://example.invalid", true],
    ["mailto:gran@example.invalid", true],
    ["/notes/1", true],
    ["#top", true],
    ["javascript:alert(1)", false],
    ["JavaScript:alert(1)", false],
    ["java\tscript:alert(1)", false],
    ["data:text/html,<script>", false],
    ["", false],
  ])("allows %j as a link address: %s", (address, allowed) => {
    expect(isAllowedLinkAddress(address)).toBe(allowed);
  });
});

describe("MarkdownEditor", () => {
  it("shows the Markdown as formatted text", () => {
    render(
      <MarkdownEditor
        label="Text"
        value={"## Plan\n\nBuy **milk**"}
        onChange={vi.fn<(markdown: string) => void>()}
      />,
    );
    expect(within(editable()).getByRole("heading", { level: 2, name: "Plan" })).toBeTruthy();
    expect(editable().querySelector("strong")?.textContent).toBe("milk");
  });

  it("is a multi-line textbox named by its label and described by its hint", () => {
    render(
      <MarkdownEditor
        label="Text"
        hint="Only you see it"
        value=""
        onChange={vi.fn<(markdown: string) => void>()}
      />,
    );
    const box = editable();
    expect(box.getAttribute("aria-multiline")).toBe("true");
    expect(box.getAttribute("aria-invalid")).toBeNull();
    const hint = document.getElementById(box.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Only you see it");
  });

  it("is described by its error, marked invalid and required", () => {
    render(
      <MarkdownEditor
        label="Text"
        required
        error="Write something"
        value=""
        onChange={vi.fn<(markdown: string) => void>()}
      />,
    );
    const box = editable();
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(box.getAttribute("aria-required")).toBe("true");
    const error = document.getElementById(box.getAttribute("aria-describedby") ?? "");
    expect(error?.textContent).toBe("Write something");
  });

  it("can't be edited or formatted while disabled", () => {
    render(
      <MarkdownEditor
        label="Text"
        disabled
        value="Hello"
        onChange={vi.fn<(markdown: string) => void>()}
      />,
    );
    expect(editable().getAttribute("contenteditable")).toBe("false");
    expect(editable().getAttribute("aria-disabled")).toBe("true");
    const toolbar = screen.getByRole("toolbar");
    for (const button of within(toolbar).getAllByRole("button")) {
      expect(button).toHaveProperty("disabled", true);
    }
  });

  it("follows disabled and error set after it shows", () => {
    const onChange = vi.fn<(markdown: string) => void>();
    const { rerender } = render(<MarkdownEditor label="Text" value="Hello" onChange={onChange} />);
    rerender(
      <MarkdownEditor label="Text" disabled error="Too long" value="Hello" onChange={onChange} />,
    );
    expect(editable().getAttribute("contenteditable")).toBe("false");
    expect(editable().getAttribute("aria-disabled")).toBe("true");
    expect(editable().getAttribute("aria-invalid")).toBe("true");
    const toolbar = screen.getByRole("toolbar");
    for (const button of within(toolbar).getAllByRole("button")) {
      expect(button).toHaveProperty("disabled", true);
    }

    rerender(<MarkdownEditor label="Text" value="Hello" onChange={onChange} />);
    expect(editable().getAttribute("contenteditable")).toBe("true");
    expect(editable().getAttribute("aria-disabled")).toBeNull();
    expect(editable().getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByRole("button", { name: "Bold" })).toHaveProperty("disabled", false);
  });

  it("shows the placeholder while empty", () => {
    const { rerender } = render(
      <MarkdownEditor
        label="Text"
        placeholder="Write a note"
        value=""
        onChange={vi.fn<(markdown: string) => void>()}
      />,
    );
    expect(editable().getAttribute("aria-placeholder")).toBe("Write a note");
    expect(screen.getByText("Write a note").getAttribute("aria-hidden")).toBe("true");
    rerender(
      <MarkdownEditor
        label="Text"
        placeholder="Write a note"
        value="Hi"
        onChange={vi.fn<(markdown: string) => void>()}
      />,
    );
    expect(screen.queryByText("Write a note")).toBeNull();
  });

  it.each([
    ["Bold", "**Hello**"],
    ["Italic", "*Hello*"],
    ["Heading", "## Hello"],
    ["Subheading", "### Hello"],
    ["Bulleted list", "- Hello"],
    ["Numbered list", "1. Hello"],
    ["Quote", "> Hello"],
  ])("%s toggles its format and emits its Markdown", async (name, markdown) => {
    const user = userEvent.setup();
    const onChange = vi.fn<(markdown: string) => void>();
    render(<ControlledEditor initial="Hello" onChange={onChange} />);
    const button = screen.getByRole("button", { name });
    expect(button.getAttribute("aria-pressed")).toBe("false");

    await selectAll(user);
    await user.click(button);
    expect(onChange).toHaveBeenLastCalledWith(markdown);
    expect(button.getAttribute("aria-pressed")).toBe("true");

    await user.click(button);
    expect(onChange).toHaveBeenLastCalledWith("Hello");
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("replaces its text when the value changes from outside", () => {
    const onChange = vi.fn<(markdown: string) => void>();
    const { rerender } = render(<MarkdownEditor label="Text" value="First" onChange={onChange} />);
    rerender(<MarkdownEditor label="Text" value="**Second**" onChange={onChange} />);
    expect(editable().querySelector("strong")?.textContent).toBe("Second");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps its selection when its own edit comes back as the value", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(markdown: string) => void>();
    render(<ControlledEditor initial="Hello" onChange={onChange} />);
    await selectAll(user);
    await user.click(screen.getByRole("button", { name: "Bold" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    // Had the echo reset the content, the selection would be lost and Italic would apply to nothing.
    await user.click(screen.getByRole("button", { name: "Italic" }));
    expect(onChange).toHaveBeenLastCalledWith("***Hello***");
  });

  describe("toolbar", () => {
    it("has 8 named buttons and controls the editable", () => {
      render(
        <MarkdownEditor label="Text" value="" onChange={vi.fn<(markdown: string) => void>()} />,
      );
      const toolbar = screen.getByRole("toolbar", { name: "Formatting" });
      expect(toolbar.getAttribute("aria-controls")).toBe(editable().id);
      expect(
        within(toolbar)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toHaveLength(8);
      expect(
        within(toolbar)
          .getAllByRole("button")
          .map((button) => button.getAttribute("aria-label")),
      ).toEqual([
        "Bold",
        "Italic",
        "Heading",
        "Subheading",
        "Bulleted list",
        "Numbered list",
        "Quote",
        "Link",
      ]);
    });

    it("is one Tab stop and moves with the arrow keys, Home and End", async () => {
      const user = userEvent.setup();
      render(
        <MarkdownEditor
          label="Text"
          value="Hello"
          onChange={vi.fn<(markdown: string) => void>()}
        />,
      );
      const toolbar = screen.getByRole("toolbar");
      const buttons = within(toolbar).getAllByRole("button");
      expect(buttons.filter((button) => button.tabIndex === 0)).toHaveLength(1);

      act(() => {
        buttons[0]?.focus();
      });
      await user.keyboard("{ArrowRight}");
      expect(document.activeElement).toBe(buttons[1]);
      await user.keyboard("{ArrowLeft}{ArrowLeft}");
      expect(document.activeElement).toBe(buttons[7]);
      await user.keyboard("{Home}");
      expect(document.activeElement).toBe(buttons[0]);
      await user.keyboard("{End}");
      expect(document.activeElement).toBe(buttons[7]);
      expect(buttons.filter((button) => button.tabIndex === 0)).toEqual([buttons[7]]);
    });

    it("shows custom labels", () => {
      render(
        <MarkdownEditor
          label="Tekst"
          value=""
          onChange={vi.fn<(markdown: string) => void>()}
          labels={{ ...englishMarkdownEditorLabels, toolbar: "Formatowanie", bold: "Pogrubienie" }}
        />,
      );
      const toolbar = screen.getByRole("toolbar", { name: "Formatowanie" });
      expect(within(toolbar).getByRole("button", { name: "Pogrubienie" })).toBeTruthy();
    });
  });

  describe("link dialog", () => {
    it("refuses a javascript: address", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<(markdown: string) => void>();
      render(<ControlledEditor initial="Hello" onChange={onChange} />);
      await selectAll(user);
      const dialog = await openLinkDialog(user);
      await user.type(within(dialog).getByLabelText("Link address"), "javascript:alert(1)");
      await user.click(within(dialog).getByRole("button", { name: "Save link" }));
      expect(within(dialog).getByText(englishMarkdownEditorLabels.invalidLinkAddress)).toBeTruthy();
      expect(onChange).not.toHaveBeenCalled();
    });

    it.each([
      ["https://example.invalid", "[Hello](https://example.invalid)"],
      ["/notes/1", "[Hello](/notes/1)"],
      ["example.invalid", "[Hello](https://example.invalid)"],
    ])("links the selection to %s", async (address, markdown) => {
      const user = userEvent.setup();
      const onChange = vi.fn<(markdown: string) => void>();
      render(<ControlledEditor initial="Hello" onChange={onChange} />);
      await selectAll(user);
      const dialog = await openLinkDialog(user);
      await user.type(within(dialog).getByLabelText("Link address"), `${address}{Enter}`);
      expect(onChange).toHaveBeenLastCalledWith(markdown);
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("inserts the address as the text with nothing selected", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<(markdown: string) => void>();
      render(<ControlledEditor initial="" onChange={onChange} />);
      act(() => {
        editable().focus();
      });
      const dialog = await openLinkDialog(user);
      await user.type(within(dialog).getByLabelText("Link address"), "/home{Enter}");
      expect(onChange).toHaveBeenLastCalledWith("[/home](/home)");
    });

    it("changes and removes the link under the cursor", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<(markdown: string) => void>();
      render(<ControlledEditor initial="[Hello](/old)" onChange={onChange} />);
      await selectAll(user);
      let dialog = await openLinkDialog(user);
      const address = within(dialog).getByLabelText<HTMLInputElement>("Link address");
      expect(address.value).toBe("/old");
      await user.clear(address);
      await user.type(address, "/new{Enter}");
      expect(onChange).toHaveBeenLastCalledWith("[Hello](/new)");

      dialog = await openLinkDialog(user);
      await user.click(within(dialog).getByRole("button", { name: "Remove link" }));
      expect(onChange).toHaveBeenLastCalledWith("Hello");
    });

    it.each([
      ["Enter", "/home{Enter}"],
      ["Save link", "/home"],
    ])("saves with %s without sending the screen's form", async (_how, typed) => {
      const user = userEvent.setup();
      const onChange = vi.fn<(markdown: string) => void>();
      const onSubmit = vi.fn<() => void>();
      render(
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <ControlledEditor initial="Hello" onChange={onChange} />
        </form>,
      );
      await selectAll(user);
      const dialog = await openLinkDialog(user);
      await user.type(within(dialog).getByLabelText("Link address"), typed);
      if (!typed.endsWith("{Enter}")) {
        await user.click(within(dialog).getByRole("button", { name: "Save link" }));
      }
      expect(onChange).toHaveBeenLastCalledWith("[Hello](/home)");
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("closes on Cancel without a change", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn<(markdown: string) => void>();
      render(<ControlledEditor initial="Hello" onChange={onChange} />);
      const dialog = await openLinkDialog(user);
      expect(within(dialog).queryByRole("button", { name: "Remove link" })).toBeNull();
      await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
