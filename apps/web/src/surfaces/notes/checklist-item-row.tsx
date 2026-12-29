import { CHECKLIST_ITEM_TEXT_MAX_LENGTH, type ChecklistItem } from "@nothomealone/contracts";
import {
  Checkbox,
  cn,
  Icon,
  IconButton,
  Input,
  Menu,
  useToast,
  type MenuItem,
} from "@nothomealone/design-system";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useChangeChecklistItem,
  useDeleteChecklistItem,
  useMoveChecklistItem,
  useTickChecklistItem,
} from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useChecklistKeys } from "./use-checklist-keys.ts";

export interface ChecklistItemRowProps {
  readonly item: ChecklistItem;
  /** False for a member who may only view: the item is read-only. */
  readonly canEdit: boolean;
  /** Names who ticked the item; undefined until the members load. */
  readonly nameOf: ((memberId: string) => string) | undefined;
  /** The item a move up puts it after, null for the first place; undefined for the first item. */
  readonly moveUpAfter: string | null | undefined;
  /** The item a move down puts it after; undefined for the last item. */
  readonly moveDownAfter: string | undefined;
  /** Whether its text takes the focus, after a move or a deletion. */
  readonly focused: boolean;
  readonly onFocused: () => void;
  /** Enter: a new item under this one, at its indent. */
  readonly onAddBelow: () => void;
  readonly onMoved: () => void;
  readonly onDeleted: () => void;
}

/**
 * One checklist item: a checkbox named by its text that ticks it at once, its text, saved on Enter
 * or when it loses the focus if changed, who ticked it, and a menu to indent, move and delete it,
 * which keys do too: Tab and Shift+Tab, Alt+↑ and Alt+↓, and Backspace once the text is empty.
 */
export function ChecklistItemRow({
  item,
  canEdit,
  nameOf,
  moveUpAfter,
  moveDownAfter,
  focused,
  onFocused,
  onAddBelow,
  onMoved,
  onDeleted,
}: ChecklistItemRowProps) {
  const { t } = useTranslation("notes");
  const toast = useToast();
  const tickedById = useId();
  const rowRef = useRef<HTMLLIElement>(null);
  const textRef = useRef<HTMLInputElement>(null);
  const tick = useTickChecklistItem(item.noteId);
  const change = useChangeChecklistItem(item.noteId);
  const move = useMoveChecklistItem(item.noteId);
  const remove = useDeleteChecklistItem(item.noteId);
  // Undefined while the text isn't changed: the row then shows it as the server has it.
  const [edited, setEdited] = useState<string | undefined>(undefined);
  const ticked = item.tickedBy !== null;
  const tickedBy =
    item.tickedBy === null || nameOf === undefined ? undefined : nameOf(item.tickedBy);
  const shown = edited ?? item.text;

  useEffect(() => {
    if (!focused) return;
    textRef.current?.focus();
    onFocused();
  }, [focused, onFocused]);

  function showError(error: unknown) {
    toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
  }

  function saveText() {
    if (edited === undefined) return;
    const text = edited.trim();
    // An item always has some text: emptied, it goes back to its own.
    if (text === "" || text === item.text) {
      setEdited(undefined);
      return;
    }
    // mutateAsync, not mutate: mutate's callbacks follow only the latest call, and an indent may
    // follow while the text saves.
    void change.mutateAsync({ itemId: item.id, text }).then(
      // What was typed while saving stays a change not saved yet.
      () => setEdited((current) => (current === edited ? undefined : current)),
      showError,
    );
  }

  function indent(by: 1 | -1) {
    void change.mutateAsync({ itemId: item.id, indent: item.indent + by }).catch(showError);
  }

  /**
   * Calls `giveFocus` once the server answers, unless the member turned to something else meanwhile:
   * taking the focus from another item's menu they just opened would close it.
   */
  function unlessFocusMovedOn(giveFocus: () => void): () => void {
    const focusedBefore = document.activeElement;
    return () => {
      const focusedNow = document.activeElement;
      const movedOn =
        focusedNow !== null &&
        focusedNow !== document.body &&
        focusedNow !== focusedBefore &&
        rowRef.current?.contains(focusedNow) !== true;
      if (!movedOn) giveFocus();
    };
  }

  function moveAfter(afterItemId: string | null) {
    move.mutate(
      { itemId: item.id, afterItemId },
      { onSuccess: unlessFocusMovedOn(onMoved), onError: showError },
    );
  }

  function deleteItem() {
    remove.mutate(item.id, { onSuccess: unlessFocusMovedOn(onDeleted), onError: showError });
  }

  const { onKeyDown, canIndent, canOutdent } = useChecklistKeys({
    text: shown,
    indent: item.indent,
    canMoveUp: moveUpAfter !== undefined,
    canMoveDown: moveDownAfter !== undefined,
    // The new item's input takes the focus, so this text saves as it loses it.
    onAddBelow,
    onIndent: () => {
      indent(1);
    },
    onOutdent: () => {
      indent(-1);
    },
    onDeleteEmpty: deleteItem,
    onMoveUp: () => {
      if (moveUpAfter !== undefined) moveAfter(moveUpAfter);
    },
    onMoveDown: () => {
      if (moveDownAfter !== undefined) moveAfter(moveDownAfter);
    },
  });

  const items: MenuItem[] = [
    {
      label: t("checklist.indent"),
      icon: <Icon name="arrow-right" size={14} />,
      disabled: !canIndent,
      onSelect: () => {
        indent(1);
      },
    },
    {
      label: t("checklist.outdent"),
      icon: <Icon name="arrow-left" size={14} />,
      disabled: !canOutdent,
      onSelect: () => {
        indent(-1);
      },
    },
    {
      label: t("checklist.moveUp"),
      icon: <Icon name="chevron-up" size={14} />,
      disabled: moveUpAfter === undefined,
      onSelect: () => {
        if (moveUpAfter !== undefined) moveAfter(moveUpAfter);
      },
    },
    {
      label: t("checklist.moveDown"),
      icon: <Icon name="chevron-down" size={14} />,
      disabled: moveDownAfter === undefined,
      onSelect: () => {
        if (moveDownAfter !== undefined) moveAfter(moveDownAfter);
      },
    },
    { divider: true },
    {
      label: t("checklist.delete"),
      icon: <Icon name="trash-2" size={14} />,
      danger: true,
      onSelect: deleteItem,
    },
  ];

  const textClass = cn(ticked && "text-subtle-foreground line-through");
  return (
    <li
      ref={rowRef}
      className={cn(
        "flex items-center gap-1 border-t border-solid border-border pr-2 first:border-t-0",
        item.indent > 0 && "pl-8",
      )}
    >
      <Checkbox
        aria-label={item.text}
        aria-describedby={tickedBy === undefined ? undefined : tickedById}
        checked={ticked}
        disabled={!canEdit || tick.isPending}
        onChange={(checked) => {
          tick.mutate({ itemId: item.id, ticked: checked }, { onError: showError });
        }}
        className="flex-none justify-center"
      />
      <div className="flex min-w-0 flex-1 flex-col py-1">
        {canEdit ? (
          <Input
            ref={textRef}
            aria-label={t("checklist.itemText")}
            autoComplete="off"
            maxLength={CHECKLIST_ITEM_TEXT_MAX_LENGTH}
            value={shown}
            onChange={(event) => {
              setEdited(event.target.value);
            }}
            onBlur={saveText}
            onKeyDown={onKeyDown}
            className="border-transparent bg-transparent shadow-none"
            inputClassName={textClass}
          />
        ) : (
          <span className={cn("type-body wrap-anywhere", textClass)}>{item.text}</span>
        )}
        {tickedBy === undefined ? null : (
          <span id={tickedById} className="type-caption text-subtle-foreground">
            {t("checklist.tickedBy", { name: tickedBy })}
          </span>
        )}
      </div>
      {canEdit ? (
        <Menu
          align="end"
          width={200}
          items={items}
          trigger={
            <IconButton
              label={t("checklist.more", { text: item.text })}
              variant="ghost"
              icon={<Icon name="more-horizontal" size={16} />}
            />
          }
        />
      ) : null}
    </li>
  );
}
