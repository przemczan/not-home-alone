import {
  CHECKLIST_ITEM_TEXT_MAX_LENGTH,
  CHECKLIST_MAX_ITEMS,
  type NewChecklistItem,
} from "@nothomealone/contracts";
import { cn, Icon, IconButton, Input, Menu, type MenuItem } from "@nothomealone/design-system";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useChecklistKeys } from "./use-checklist-keys.ts";

/** An item of a checklist not saved yet; `key` names it in the page alone. */
export interface DraftItem {
  readonly key: string;
  readonly text: string;
  readonly indent: number;
}

let lastKey = 0;

/** A new empty item of a draft, at the indent given. */
export function draftItem(indent = 0): DraftItem {
  lastKey += 1;
  return { key: `item-${lastKey}`, text: "", indent };
}

/** The items a draft saves: those with some text, trimmed. */
export function itemsToSave(items: readonly DraftItem[]): NewChecklistItem[] {
  return items.flatMap(({ text, indent }) => {
    const trimmed = text.trim();
    return trimmed === "" ? [] : [{ text: trimmed, indent }];
  });
}

/**
 * The items of a new note's checklist, kept in the page until the note is saved, with the keys of
 * a saved checklist and a menu doing what they do. The first item takes the focus as it opens.
 */
export function DraftChecklist({
  items,
  onItemsChange,
  readOnly,
}: {
  readonly items: readonly DraftItem[];
  readonly onItemsChange: (items: readonly DraftItem[]) => void;
  /** While the note is saved: nothing changes. */
  readonly readOnly: boolean;
}) {
  const { t } = useTranslation("notes");
  const headingId = useId();
  const inputs = useRef(new Map<string, HTMLInputElement>());
  // The item whose text takes the focus once rendered: the first, then one added, moved, or before
  // one deleted.
  const focusNext = useRef<string | undefined>(items[0]?.key);
  const full = items.length >= CHECKLIST_MAX_ITEMS;
  const count = itemsToSave(items).length;

  useEffect(() => {
    if (focusNext.current === undefined) return;
    inputs.current.get(focusNext.current)?.focus();
    focusNext.current = undefined;
  });

  function change(index: number, changed: Partial<DraftItem>) {
    onItemsChange(items.map((item, at) => (at === index ? { ...item, ...changed } : item)));
  }

  function addAt(index: number, indent: number) {
    if (full) return;
    const added = draftItem(indent);
    onItemsChange(items.toSpliced(index, 0, added));
    focusNext.current = added.key;
  }

  function remove(index: number) {
    const rest = items.toSpliced(index, 1);
    onItemsChange(rest);
    focusNext.current = (rest[index - 1] ?? rest[index])?.key;
  }

  function move(index: number, by: -1 | 1) {
    const item = items[index];
    if (item === undefined) return;
    onItemsChange(items.toSpliced(index, 1).toSpliced(index + by, 0, item));
    // Moving its element takes the focus from it.
    focusNext.current = item.key;
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id={headingId} className="m-0 type-label text-foreground">
          {t("newNote.items")}
        </h2>
        <span className="type-caption text-subtle-foreground">
          {t("newNote.itemCount", { count })}
        </span>
      </div>
      <div className="rounded-md border border-solid border-border p-1">
        <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
          {items.map((item, index) => (
            <DraftItemRow
              key={item.key}
              item={item}
              readOnly={readOnly}
              canAdd={!full}
              canMoveUp={index > 0}
              canMoveDown={index < items.length - 1}
              canDelete={items.length > 1}
              inputRef={(input) => {
                if (input === null) inputs.current.delete(item.key);
                else inputs.current.set(item.key, input);
              }}
              onTextChange={(text) => {
                change(index, { text });
              }}
              onIndent={(by) => {
                change(index, { indent: item.indent + by });
              }}
              onAddBelow={() => {
                addAt(index + 1, item.indent);
              }}
              onDelete={() => {
                remove(index);
              }}
              onMove={(by) => {
                move(index, by);
              }}
            />
          ))}
        </ul>
        <button
          type="button"
          disabled={readOnly || full}
          onClick={() => {
            addAt(items.length, 0);
          }}
          className="flex min-h-control-md w-full cursor-pointer items-center gap-2.5 rounded-sm border-0 bg-transparent px-3 type-label text-muted-foreground hover:bg-accent hover:text-foreground focus-ring-inset disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Icon name="plus" size={16} />
          {t("checklist.newItem")}
        </button>
      </div>
      <p className="m-0 hidden flex-wrap items-center gap-x-3.5 gap-y-1.5 type-caption text-subtle-foreground md:flex">
        <KeyHint keys={["Enter"]}>{t("newNote.keys.newItem")}</KeyHint>
        <KeyHint keys={["Tab"]}>{t("newNote.keys.indent")}</KeyHint>
        <KeyHint keys={["Shift", "Tab"]}>{t("newNote.keys.outdent")}</KeyHint>
        <KeyHint keys={["Alt", "↑", "↓"]}>{t("newNote.keys.move")}</KeyHint>
        <KeyHint keys={["⌫"]}>{t("newNote.keys.deleteEmpty")}</KeyHint>
      </p>
    </section>
  );
}

function KeyHint({
  keys,
  children,
}: {
  readonly keys: readonly string[];
  readonly children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      {keys.map((key) => (
        <kbd
          key={key}
          className="inline-grid h-5.5 min-w-5.5 place-items-center rounded-sm border border-b-2 border-solid border-border-strong bg-card px-1.5 text-muted-foreground"
        >
          {key}
        </kbd>
      ))}
      {children}
    </span>
  );
}

/**
 * One item of the draft: an empty box where a saved item's checkbox would be, its text, and a menu
 * to indent, move and delete it.
 */
function DraftItemRow({
  item,
  readOnly,
  canAdd,
  canMoveUp,
  canMoveDown,
  canDelete,
  inputRef,
  onTextChange,
  onIndent,
  onAddBelow,
  onDelete,
  onMove,
}: {
  readonly item: DraftItem;
  readonly readOnly: boolean;
  readonly canAdd: boolean;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  /** False for the only item, so the draft always has one to type in. */
  readonly canDelete: boolean;
  readonly inputRef: (input: HTMLInputElement | null) => void;
  readonly onTextChange: (text: string) => void;
  readonly onIndent: (by: 1 | -1) => void;
  readonly onAddBelow: () => void;
  readonly onDelete: () => void;
  readonly onMove: (by: -1 | 1) => void;
}) {
  const { t } = useTranslation("notes");
  const { onKeyDown, canIndent, canOutdent } = useChecklistKeys({
    text: item.text,
    indent: item.indent,
    canMoveUp,
    canMoveDown,
    onAddBelow: () => {
      if (canAdd) onAddBelow();
    },
    onIndent: () => {
      onIndent(1);
    },
    onOutdent: () => {
      onIndent(-1);
    },
    onDeleteEmpty: () => {
      if (canDelete) onDelete();
    },
    onMoveUp: () => {
      onMove(-1);
    },
    onMoveDown: () => {
      onMove(1);
    },
  });

  const menu: MenuItem[] = [
    {
      label: t("checklist.indent"),
      icon: <Icon name="arrow-right" size={14} />,
      disabled: !canIndent,
      onSelect: () => {
        onIndent(1);
      },
    },
    {
      label: t("checklist.outdent"),
      icon: <Icon name="arrow-left" size={14} />,
      disabled: !canOutdent,
      onSelect: () => {
        onIndent(-1);
      },
    },
    {
      label: t("checklist.moveUp"),
      icon: <Icon name="chevron-up" size={14} />,
      disabled: !canMoveUp,
      onSelect: () => {
        onMove(-1);
      },
    },
    {
      label: t("checklist.moveDown"),
      icon: <Icon name="chevron-down" size={14} />,
      disabled: !canMoveDown,
      onSelect: () => {
        onMove(1);
      },
    },
    { divider: true },
    {
      label: t("checklist.delete"),
      icon: <Icon name="trash-2" size={14} />,
      danger: true,
      disabled: !canDelete,
      onSelect: onDelete,
    },
  ];

  return (
    <li
      className={cn(
        "flex items-center gap-0.5 border-t border-solid border-border first:border-t-0",
        item.indent > 0 && "pl-8",
      )}
    >
      <span aria-hidden="true" className="grid size-control-md flex-none place-items-center">
        <span className="size-4 rounded-sm border border-dashed border-border-strong" />
      </span>
      <Input
        ref={inputRef}
        aria-label={t("checklist.itemText")}
        placeholder={t("checklist.newItem")}
        autoComplete="off"
        maxLength={CHECKLIST_ITEM_TEXT_MAX_LENGTH}
        readOnly={readOnly}
        value={item.text}
        onChange={(event) => {
          onTextChange(event.target.value);
        }}
        onKeyDown={readOnly ? undefined : onKeyDown}
        // A plain row until it takes the focus, as a saved item is.
        className="min-w-0 flex-1 border-transparent bg-transparent shadow-none"
      />
      <Menu
        align="end"
        width={200}
        items={menu}
        trigger={
          <IconButton
            label={
              item.text.trim() === ""
                ? t("newNote.moreForEmpty")
                : t("checklist.more", { text: item.text.trim() })
            }
            variant="ghost"
            disabled={readOnly}
            icon={<Icon name="more-horizontal" size={16} />}
          />
        }
      />
    </li>
  );
}
