import type { ChainedCommands, Editor } from "@tiptap/core";
import { AllSelection, TextSelection } from "@tiptap/pm/state";
import { useEditorState } from "@tiptap/react";
import { useRef, useState } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { toCssLength } from "../../lib/toCssLength.ts";
import { Icon, type IconName } from "../Icon/index.ts";
import { IconButton } from "../IconButton/index.ts";
import type { MarkdownEditorLabels } from "./labels.ts";

type FormatName =
  "bold" | "italic" | "heading" | "subheading" | "bulletedList" | "numberedList" | "quote";

interface Format {
  name: FormatName;
  icon: IconName;
  isActive: (editor: Editor) => boolean;
  toggle: (chain: ChainedCommands) => ChainedCommands;
}

/** The toggles, in toolbar order; the Link button comes after them. */
const formats: readonly Format[] = [
  {
    name: "bold",
    icon: "bold",
    isActive: (editor) => editor.isActive("bold"),
    toggle: (chain) => chain.toggleBold(),
  },
  {
    name: "italic",
    icon: "italic",
    isActive: (editor) => editor.isActive("italic"),
    toggle: (chain) => chain.toggleItalic(),
  },
  {
    name: "heading",
    icon: "heading-2",
    isActive: (editor) => editor.isActive("heading", { level: 2 }),
    toggle: (chain) => chain.toggleHeading({ level: 2 }),
  },
  {
    name: "subheading",
    icon: "heading-3",
    isActive: (editor) => editor.isActive("heading", { level: 3 }),
    toggle: (chain) => chain.toggleHeading({ level: 3 }),
  },
  {
    name: "bulletedList",
    icon: "list",
    isActive: (editor) => editor.isActive("bulletList"),
    toggle: (chain) => chain.toggleBulletList(),
  },
  {
    name: "numberedList",
    icon: "list-ordered",
    isActive: (editor) => editor.isActive("orderedList"),
    toggle: (chain) => chain.toggleOrderedList(),
  },
  {
    name: "quote",
    icon: "text-quote",
    isActive: (editor) => editor.isActive("blockquote"),
    toggle: (chain) => chain.toggleBlockquote(),
  },
];

/**
 * Turns a whole-document selection (Ctrl+A) into the text selection over the same text. A block
 * format can wrap the document's blocks from either, but lift them back out of a quote or list
 * only from a selection inside it.
 */
function selectingText(chain: ChainedCommands): ChainedCommands {
  return chain.command(({ tr }) => {
    if (tr.selection instanceof AllSelection) {
      tr.setSelection(
        TextSelection.between(tr.doc.resolve(0), tr.doc.resolve(tr.doc.content.size)),
      );
    }
    return true;
  });
}

interface FormatState {
  active: boolean;
  enabled: boolean;
}

/** Each format's state at the selection; whether the editor is disabled is the toolbar's prop. */
function readFormatStates(editor: Editor): Record<FormatName, FormatState> {
  const entries = formats.map((format): [FormatName, FormatState] => [
    format.name,
    {
      active: format.isActive(editor),
      enabled: format.toggle(selectingText(editor.can().chain())).run(),
    },
  ]);
  // The entries name every format, so the record is whole.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return Object.fromEntries(entries) as Record<FormatName, FormatState>;
}

/** The keys that move along the toolbar, to the index they move to among `count` buttons. */
function nextIndex(key: string, current: number, count: number): number | undefined {
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return undefined;
  }
}

/** Keeps the editor's selection and focus when a toolbar button is pressed with a mouse or a tap. */
function keepSelection(event: React.MouseEvent): void {
  event.preventDefault();
}

export interface MarkdownToolbarProps {
  editor: Editor;
  labels: MarkdownEditorLabels;
  /** The editable's id, for `aria-controls`. */
  editableId: string;
  /** Opens the link dialog. */
  onLink: () => void;
  /** The on-screen keyboard's height, which lifts the sticky toolbar above it. */
  keyboardInset: number;
  /**
   * Disables every button. A prop rather than the editor's own state, as turning the editor
   * read-only makes no transaction for the toolbar to see.
   */
  disabled: boolean;
}

/**
 * MarkdownEditor's formatting toolbar: one Tab stop, with the arrow keys, Home and End moving
 * between its buttons (roving tabindex). A press keeps the editor's selection, as the button never
 * takes focus from a mouse or a tap.
 */
export function MarkdownToolbar({
  editor,
  labels,
  editableId,
  onLink,
  keyboardInset,
  disabled,
}: MarkdownToolbarProps) {
  const formatStates = useEditorState({
    editor,
    selector: ({ editor: current }) => readFormatStates(current),
  });
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [focusIndex, setFocusIndex] = useState(0);

  const buttonEnabled = (index: number): boolean => {
    const format = formats[index];
    return !disabled && (format === undefined || formatStates[format.name].enabled);
  };
  const buttonCount = formats.length + 1;
  const tabStop = buttonEnabled(focusIndex)
    ? focusIndex
    : Array.from({ length: buttonCount }, (_, index) => index).find(buttonEnabled);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const buttons = [
      ...(toolbarRef.current?.querySelectorAll<HTMLButtonElement>("button:enabled") ?? []),
    ];
    const current = buttons.findIndex((button) => button === document.activeElement);
    const target = buttons[nextIndex(event.key, Math.max(current, 0), buttons.length) ?? -1];
    if (target === undefined) return;
    event.preventDefault();
    target.focus();
    setFocusIndex(Number(target.dataset["index"]));
  };

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label={labels.toolbar}
      aria-controls={editableId}
      onKeyDown={onKeyDown}
      style={{ "--nha-editor-keyboard": toCssLength(keyboardInset) }}
      className="sticky bottom-(--nha-editor-keyboard) flex gap-0.5 overflow-x-auto rounded-b-md border-0 border-t border-solid border-border bg-card p-0.5"
    >
      {formats.map((format, index) => {
        const { active } = formatStates[format.name];
        return (
          <IconButton
            key={format.name}
            data-index={index}
            tabIndex={index === tabStop ? 0 : -1}
            label={labels[format.name]}
            icon={<Icon name={format.icon} />}
            aria-pressed={active}
            disabled={!buttonEnabled(index)}
            onMouseDown={keepSelection}
            onFocus={() => {
              setFocusIndex(index);
            }}
            onClick={() => {
              format.toggle(selectingText(editor.chain().focus())).run();
            }}
            // Inset: the toolbar scrolls sideways, which would crop a ring drawn outside.
            className={cn("focus-ring-inset", active && "bg-accent-pressed text-foreground")}
          />
        );
      })}
      <IconButton
        data-index={formats.length}
        tabIndex={formats.length === tabStop ? 0 : -1}
        label={labels.link}
        icon={<Icon name="link" />}
        aria-haspopup="dialog"
        disabled={disabled}
        onMouseDown={keepSelection}
        onFocus={() => {
          setFocusIndex(formats.length);
        }}
        onClick={onLink}
        className="focus-ring-inset"
      />
    </div>
  );
}
