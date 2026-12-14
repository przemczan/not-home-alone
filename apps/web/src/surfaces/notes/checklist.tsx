import {
  CHECKLIST_ITEM_TEXT_MAX_LENGTH,
  CHECKLIST_MAX_INDENT,
  type ChecklistItem,
} from "@nothomealone/contracts";
import { Alert, Button, cn, Icon, Input, useToast } from "@nothomealone/design-system";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAddChecklistItem, useChecklist } from "../../api/notes.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { ChecklistItemRow } from "./checklist-item-row.tsx";
import { useMemberName } from "./use-member-name.ts";

/** The input for a new item under one of the items, as Enter in that item opens it. */
interface Insertion {
  readonly afterItemId: string;
  readonly indent: number;
  /** Counts each Enter, so Enter again under the same item gives its input the focus again. */
  readonly request: number;
}

/**
 * A note's checklist under its text, each item saved on its own. A note with none offers to start
 * one to a member who may edit; `startNew` starts it at once, its new item's input focused.
 */
export function Checklist({
  noteId,
  canEdit,
  startNew,
}: {
  readonly noteId: string;
  readonly canEdit: boolean;
  readonly startNew: boolean;
}) {
  const { t } = useTranslation("notes");
  const checklist = useChecklist(noteId);
  const nameOf = useMemberName();
  const headingId = useId();
  const [started, setStarted] = useState(startNew);
  const [insertion, setInsertion] = useState<Insertion | undefined>(undefined);
  const [focusItemId, setFocusItemId] = useState<string | undefined>(undefined);

  if (checklist.isError) return <Alert tone="danger">{t("checklist.loadFailed")}</Alert>;
  if (!checklist.isSuccess) return null;
  const { items } = checklist.data;
  if (items.length === 0 && !started) {
    return canEdit ? (
      <div>
        <Button
          variant="secondary"
          iconLeft={<Icon name="list-checks" size={14} />}
          onClick={() => {
            setStarted(true);
          }}
        >
          {t("checklist.add")}
        </Button>
      </div>
    ) : null;
  }

  function insertAfter(item: ChecklistItem) {
    setInsertion((current) => ({
      afterItemId: item.id,
      indent: item.indent,
      request: (current?.request ?? 0) + 1,
    }));
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="m-0 type-label text-subtle-foreground">
        {t("checklist.label")}
      </h2>
      <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
        {items.flatMap((item, index) => [
          <ChecklistItemRow
            key={item.id}
            item={item}
            canEdit={canEdit}
            nameOf={nameOf}
            moveUpAfter={index === 0 ? undefined : (items[index - 2]?.id ?? null)}
            moveDownAfter={items[index + 1]?.id}
            focused={focusItemId === item.id}
            onFocused={() => {
              setFocusItemId(undefined);
            }}
            onAddBelow={() => {
              insertAfter(item);
            }}
            onMoved={() => {
              setFocusItemId(item.id);
            }}
            onDeleted={() => {
              setFocusItemId(items[index - 1]?.id);
            }}
          />,
          insertion?.afterItemId === item.id ? (
            // Keyed by its item, so it starts again at that item's indent.
            <li key={`new-${item.id}`}>
              <NewItemInput
                noteId={noteId}
                afterItemId={item.id}
                startIndent={insertion.indent}
                focusRequest={insertion.request}
                onAdded={insertAfter}
                onClose={() => {
                  setInsertion(undefined);
                }}
              />
            </li>
          ) : null,
        ])}
      </ul>
      {canEdit ? (
        <NewItemInput
          noteId={noteId}
          startIndent={0}
          focusRequest={started && items.length === 0 ? 1 : 0}
        />
      ) : null}
    </section>
  );
}

/**
 * The input for a new item, under an item or, with no `afterItemId`, at the end. Enter adds what
 * was typed and leaves an empty input under the item it added; Tab and Shift+Tab set its indent.
 * Losing the focus adds what was typed too. One under an item closes on Escape, or once it loses
 * the focus.
 */
function NewItemInput({
  noteId,
  afterItemId,
  startIndent,
  focusRequest,
  onAdded,
  onClose,
}: {
  readonly noteId: string;
  readonly afterItemId?: string;
  readonly startIndent: number;
  /** Takes the focus while above 0, and again each time it grows. */
  readonly focusRequest: number;
  readonly onAdded?: (item: ChecklistItem) => void;
  readonly onClose?: () => void;
}) {
  const { t } = useTranslation("notes");
  const toast = useToast();
  const add = useAddChecklistItem(noteId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [indent, setIndent] = useState(startIndent);

  useEffect(() => {
    if (focusRequest > 0) inputRef.current?.focus();
  }, [focusRequest]);

  function submit(then: "next" | "close") {
    const trimmed = text.trim();
    if (trimmed === "") {
      if (then === "close") onClose?.();
      return;
    }
    // A second Enter before the first is answered would put its item in the wrong place.
    if (add.isPending) return;
    add.mutate(
      { text: trimmed, indent, ...(afterItemId === undefined ? {} : { afterItemId }) },
      {
        onSuccess: (item) => {
          setText("");
          if (then === "close") onClose?.();
          else onAdded?.(item);
        },
        onError: (error) => {
          toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
        },
      },
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit("next");
    } else if (event.key === "Escape" && onClose !== undefined) {
      event.preventDefault();
      onClose();
    } else if (
      event.key === "Tab" &&
      (event.shiftKey ? indent > 0 : indent < CHECKLIST_MAX_INDENT)
    ) {
      event.preventDefault();
      setIndent(indent + (event.shiftKey ? -1 : 1));
    }
  }

  return (
    <div className={cn("flex items-center gap-1 py-1 pr-2", indent > 0 && "pl-8")}>
      <span className="grid size-control-md flex-none place-items-center text-subtle-foreground">
        <Icon name="plus" size={16} />
      </span>
      <Input
        ref={inputRef}
        aria-label={t("checklist.newItem")}
        placeholder={t("checklist.newItem")}
        autoComplete="off"
        maxLength={CHECKLIST_ITEM_TEXT_MAX_LENGTH}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onBlur={() => {
          submit("close");
        }}
        onKeyDown={onKeyDown}
        className="min-w-0 flex-1"
      />
    </div>
  );
}
