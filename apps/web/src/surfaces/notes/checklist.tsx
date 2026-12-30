import {
  CHECKLIST_ITEM_TEXT_MAX_LENGTH,
  CHECKLIST_MAX_INDENT,
  type ChecklistItem,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  cn,
  Icon,
  Input,
  ProgressBar,
  useToast,
} from "@nothomealone/design-system";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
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
 * A note's checklist in a card under its text, with how many of its items are done, each item saved
 * on its own. A note with none offers to start one to a member who may edit, its new item's input
 * focused.
 */
export function Checklist({
  noteId,
  canEdit,
}: {
  readonly noteId: string;
  readonly canEdit: boolean;
}) {
  const { t } = useTranslation("notes");
  const checklist = useChecklist(noteId);
  const nameOf = useMemberName();
  const [started, setStarted] = useState(false);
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

  const ticked = items.filter((item) => item.tickedBy !== null).length;
  return (
    <Card
      title={t("checklist.label")}
      padding="none"
      actions={
        items.length === 0 ? null : (
          <span className="flex items-center gap-2.5 type-body-sm whitespace-nowrap text-muted-foreground tabular-nums">
            {/* The words beside it say how far along it is; under 768px they keep the title's room alone. */}
            <span aria-hidden="true" className="hidden w-24 md:block">
              <ProgressBar value={ticked} max={items.length} />
            </span>
            {t("checklist.done", { ticked, count: items.length })}
          </span>
        )
      }
    >
      <ul aria-label={t("checklist.label")} className="m-0 flex list-none flex-col px-2 py-1">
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
        <div className="px-2 pb-1">
          <NewItemInput
            noteId={noteId}
            startIndent={0}
            focusRequest={started && items.length === 0 ? 1 : 0}
          />
        </div>
      ) : null}
    </Card>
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
    // Under an item, a second Enter before the first is answered would put its item in the wrong
    // place; at the end, adds are sent in turn (useAddChecklistItem), so the next can be typed at once.
    if (afterItemId !== undefined && add.isPending) return;
    setText("");
    void addItem(trimmed, then);
  }

  // mutateAsync, not mutate: mutate's callbacks follow only the latest of several adds in flight.
  async function addItem(trimmed: string, then: "next" | "close") {
    let item: ChecklistItem;
    try {
      item = await add.mutateAsync({
        text: trimmed,
        indent,
        ...(afterItemId === undefined ? {} : { afterItemId }),
      });
    } catch (error) {
      // Back in the input to try again, unless something else was typed there since.
      setText((current) => (current === "" ? trimmed : current));
      toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
      return;
    }
    // Closed while the add was being answered, as by Escape: opening the next input now would take
    // the focus from what the member turned to, and closing would close an input opened since.
    if (inputRef.current === null) return;
    if (then === "close") onClose?.();
    else onAdded?.(item);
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
