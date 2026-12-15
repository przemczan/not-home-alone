import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useId, useState } from "react";
import { cn } from "../../lib/cn.ts";
import { Field, useFieldControl } from "../Field/index.ts";
import { markdownExtensions } from "./extensions.ts";
import { englishMarkdownEditorLabels, type MarkdownEditorLabels } from "./labels.ts";
import { LinkDialog } from "./LinkDialog.tsx";
import { MarkdownToolbar } from "./MarkdownToolbar.tsx";
import { proseAttribute, proseClasses } from "./prose.ts";
import { useKeyboardInset } from "./useKeyboardInset.ts";

const boxClasses = [
  "relative flex min-w-0 flex-col rounded-md border border-solid border-input bg-card shadow-xs",
  // A field: its edge darkens on hover, and turns Ember with the 3px halo while typing, as Input.
  "transition duration-fast ease-out hover:not-focus-within:border-muted-foreground focus-within:border-ring focus-within:shadow-halo",
];

export interface MarkdownEditorProps {
  /** The text, as Markdown. The editor follows a new value; its own edits come back through `onChange`. */
  value: string;
  /** Called with the text as Markdown after each edit. */
  onChange: (markdown: string) => void;
  /** The visible label; it names the editor (`aria-labelledby`). */
  label?: string | undefined;
  /** Helper text under the editor, linked with `aria-describedby`. */
  hint?: string | undefined;
  /** Error message: turns the border red, replaces the hint and sets `aria-invalid`. */
  error?: string | undefined;
  /** Marks the label required and sets `aria-required`. */
  required?: boolean | undefined;
  /** The editable's `id`; generated when left out. */
  id?: string | undefined;
  /** Shown while the editor is empty, and as `aria-placeholder`. */
  placeholder?: string | undefined;
  /** @defaultValue false */
  disabled?: boolean;
  /**
   * Puts the cursor at the end of the text on mount.
   * @defaultValue false
   */
  autoFocus?: boolean;
  /** Called when the editable loses focus. */
  onBlur?: (() => void) | undefined;
  /** Classes for the editor's box. */
  className?: string;
  /**
   * The toolbar's and the link dialog's words in the screen's language.
   * @defaultValue English
   */
  labels?: MarkdownEditorLabels;
}

type MarkdownEditorControlProps = Omit<MarkdownEditorProps, "label" | "hint" | "error" | "id">;

/** The editable's attributes; ProseMirror takes strings only, so unset ones are left out. */
function editableAttributes(
  attributes: Record<string, string | false | undefined>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(attributes).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

function MarkdownEditorControl({
  value,
  onChange,
  required = false,
  placeholder,
  disabled = false,
  autoFocus = false,
  onBlur,
  className,
  labels = englishMarkdownEditorLabels,
}: MarkdownEditorControlProps) {
  const field = useFieldControl();
  const generatedId = useId();
  const editableId = field?.id ?? generatedId;
  const invalid = field?.invalid === true;
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const keyboardInset = useKeyboardInset(focused);

  const editor = useEditor({
    extensions: markdownExtensions(),
    content: value,
    contentType: "markdown",
    editable: !disabled,
    autofocus: autoFocus ? "end" : false,
    // Tiptap would add a <style> element, which the CSP refuses; proseClasses style the content.
    injectCSS: false,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: editableAttributes({
        id: editableId,
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": field?.labelledBy,
        "aria-describedby": field?.describedBy,
        "aria-invalid": invalid && "true",
        "aria-required": (required || field?.required === true) && "true",
        "aria-disabled": disabled && "true",
        "aria-placeholder": placeholder,
        [proseAttribute]: "",
        class: cn(proseClasses, "min-h-control-md px-2.5 py-2"),
      }),
    },
    onUpdate: ({ editor: updated }) => {
      onChange(updated.getMarkdown());
    },
    onBlur: () => {
      onBlur?.();
    },
  });
  const empty = useEditorState({ editor, selector: ({ editor: current }) => current.isEmpty });

  useEffect(() => {
    editor.setEditable(!disabled, false);
  }, [editor, disabled]);

  // A new value from outside replaces the text. The editor's own edit, echoed back, already matches
  // and is left alone, so the cursor stays where it is.
  useEffect(() => {
    if (value !== editor.getMarkdown()) {
      editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
    }
  }, [editor, value]);

  return (
    <div
      className={cn(
        boxClasses,
        invalid &&
          "border-destructive hover:not-focus-within:border-destructive focus-within:border-destructive",
        disabled && "cursor-not-allowed bg-muted opacity-50 hover:not-focus-within:border-input",
        className,
      )}
      onFocus={() => {
        setFocused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <div className="relative">
        {empty && placeholder !== undefined && (
          <p
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 m-0 truncate px-2.5 py-2 type-body text-subtle-foreground"
          >
            {placeholder}
          </p>
        )}
        <EditorContent editor={editor} />
      </div>
      <MarkdownToolbar
        editor={editor}
        labels={labels}
        editableId={editableId}
        keyboardInset={keyboardInset}
        disabled={disabled}
        onLink={() => {
          setLinkDialogOpen(true);
        }}
      />
      {linkDialogOpen && (
        <LinkDialog
          editor={editor}
          labels={labels}
          onClose={() => {
            setLinkDialogOpen(false);
          }}
        />
      )}
    </div>
  );
}

/**
 * A formatted-text editor whose value goes in and comes out as Markdown: members see headings, bold,
 * italic, lists, quotes and links, never `**` or `#`. Only what Markdown stores can be made. A
 * toolbar of 44px buttons sits under the text and above a phone's keyboard. Built on Tiptap
 * (design-system ADR 0012); screens use this component, never Tiptap.
 *
 * @example
 * <MarkdownEditor label="Text" value={text} onChange={setText} labels={useMarkdownEditorLabels()} />
 */
export function MarkdownEditor({ label, hint, error, required, id, ...rest }: MarkdownEditorProps) {
  return (
    <Field label={label} hint={hint} error={error} required={required} htmlFor={id}>
      <MarkdownEditorControl required={required} {...rest} />
    </Field>
  );
}
