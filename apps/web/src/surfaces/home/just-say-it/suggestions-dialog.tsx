import { problemTypes, type Suggestion } from "@nothomealone/contracts";
import {
  breakpointQueries,
  Button,
  Dialog,
  Drawer,
  useMediaQuery,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateCalendarEvent } from "../../../api/calendar.ts";
import { ServerUnreachable } from "../../../api/client.ts";
import { newChangeId } from "../../../api/offline/client-id.ts";
import { useAddShoppingItemOnline } from "../../../api/shopping-list.ts";
import { useCreateTask } from "../../../api/tasks.ts";
import { commonErrorKey, problemTypeOf } from "../../../shell/errors.ts";
import { useOnline } from "../../../shell/use-online.ts";
import {
  draftOf,
  fieldErrorsOf,
  newEventOf,
  newItemOf,
  newTaskOf,
  titleOf,
  unclearPersonOf,
  type Draft,
} from "./drafts.ts";
import { SuggestionRow, type Entry } from "./suggestion-row.tsx";
import { listFor, useListsToAddTo, type ListsToAddTo } from "./use-lists-to-add-to.ts";

/** Adds one suggestion through its module's own route, as the member's own. */
function useAddDraft() {
  const createEvent = useCreateCalendarEvent();
  const addItem = useAddShoppingItemOnline();
  const createTask = useCreateTask();
  return async (id: string, draft: Draft, listId: string): Promise<void> => {
    switch (draft.kind) {
      case "event":
        await createEvent.mutateAsync(newEventOf(draft));
        return;
      case "shopping-item":
        await addItem.mutateAsync({ id, listId, ...newItemOf(draft) });
        return;
      case "task":
        await createTask.mutateAsync(newTaskOf(draft));
    }
  };
}

/** Whether the list itself refused the item, so another must be chosen. */
function isListRefused(error: unknown, draft: Draft): boolean {
  const type = problemTypeOf(error);
  return (
    draft.kind === "shopping-item" &&
    (type === problemTypes.listArchived || type === problemTypes.notFound)
  );
}

/** Why a suggestion wasn't added. */
function failureText(error: unknown, draft: Draft, list: string, t: TFunction): string {
  if (isListRefused(error, draft)) {
    const isArchived = problemTypeOf(error) === problemTypes.listArchived;
    return t(isArchived ? "justSayIt.refused.listArchived" : "justSayIt.refused.listGone", {
      list,
    });
  }
  // Only a shopping item's id makes a second try safe.
  if (error instanceof ServerUnreachable && draft.kind !== "shopping-item") {
    return t("justSayIt.refused.noAnswer");
  }
  switch (problemTypeOf(error)) {
    case problemTypes.participantNotAllowed:
      return t("calendar:form.participantNotAllowed");
    case problemTypes.assigneeNotAllowed:
      return t("tasks:form.assigneeNotAllowed");
    default:
      return t(commonErrorKey(error));
  }
}

/** The key of what the member must do before a suggestion can be added; undefined when nothing. */
function blockedBy(draft: Draft, { lists }: ListsToAddTo): string | undefined {
  if (unclearPersonOf(draft) !== undefined) return `justSayIt.blocked.${draft.kind}`;
  if (Object.keys(fieldErrorsOf(draft)).length > 0) return "justSayIt.blocked.fields";
  if (
    draft.kind === "shopping-item" &&
    lists !== undefined &&
    listFor(draft, lists) === undefined
  ) {
    return "justSayIt.blocked.list";
  }
  return undefined;
}

/**
 * What a sentence suggests adding, a dialog or a phone's sheet: the member changes or leaves out
 * any, and nothing is added before they confirm. One that fails stays with its reason while the
 * others are added.
 */
export function SuggestionsDialog({
  sentence,
  suggestions,
  onAdded,
  onClose,
}: {
  readonly sentence: string;
  readonly suggestions: readonly Suggestion[];
  /** Called with the titles added, once the rest are added or left out. */
  readonly onAdded: (titles: readonly string[]) => void;
  /** Called when the member closes it with nothing added. */
  readonly onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const wide = useMediaQuery(breakpointQueries.md);
  const online = useOnline();
  const addDraft = useAddDraft();
  const lists = useListsToAddTo(suggestions.some(({ kind }) => kind === "shopping-item"));
  const [entries, setEntries] = useState<readonly Entry[]>(() =>
    suggestions.map((suggestion) => ({
      id: newChangeId(),
      draft: draftOf(suggestion, i18n.language),
      leftOut: false,
      open: false,
      failure: undefined,
    })),
  );
  const [added, setAdded] = useState<readonly string[]>([]);
  const [adding, setAdding] = useState(false);
  // Takes the focus first, so the suggestions are read before anything can be added.
  const list = useRef<HTMLUListElement>(null);

  const chosen = entries.filter(({ leftOut }) => !leftOut);
  const blocked = chosen
    .map(({ draft }) => blockedBy(draft, lists))
    .find((reason) => reason !== undefined);
  const listsPending =
    lists.lists === undefined && chosen.some(({ draft }) => draft.kind === "shopping-item");
  const failed = chosen.some(({ failure }) => failure !== undefined);

  function change(id: string, changes: Partial<Entry>) {
    setEntries((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, ...changes } : entry)),
    );
  }

  async function addOne(entry: Entry): Promise<Entry | undefined> {
    const { id, draft } = entry;
    const to = draft.kind === "shopping-item" ? listFor(draft, lists.lists) : undefined;
    try {
      await addDraft(id, draft, to?.id ?? "");
      if (to !== undefined) lists.remember(to.id);
      return undefined;
    } catch (error) {
      return {
        ...entry,
        open: false,
        failure: failureText(error, draft, to?.name ?? "", t),
        draft:
          draft.kind === "shopping-item"
            ? { ...draft, listId: isListRefused(error, draft) ? "" : to?.id }
            : draft,
      };
    }
  }

  async function add() {
    setAdding(true);
    const left = (await Promise.all(chosen.map(addOne))).filter((entry) => entry !== undefined);
    const titles = [
      ...added,
      ...chosen
        .filter(({ id }) => !left.some((entry) => entry.id === id))
        .map(({ draft }) => titleOf(draft)),
    ];
    if (left.length === 0) {
      onAdded(titles);
      return;
    }
    setAdded(titles);
    setEntries((current) =>
      current.flatMap((entry) =>
        entry.leftOut ? [entry] : left.filter(({ id }) => id === entry.id),
      ),
    );
    setAdding(false);
    // The button pressed was disabled meanwhile, so it lost the focus.
    list.current?.focus();
  }

  const title =
    added.length > 0
      ? t("justSayIt.partlyAdded", { added: added.length, left: chosen.length })
      : t("justSayIt.thingsToAdd", { count: chosen.length });
  const note = !online
    ? t("justSayIt.offline")
    : blocked !== undefined
      ? t(blocked)
      : wide && added.length === 0
        ? t("justSayIt.nothingYet")
        : undefined;

  /** Once some were added, closing leaves out the rest: suggesting again would repeat those added. */
  function close() {
    if (added.length > 0) onAdded(added);
    else onClose();
  }

  const actions = (
    <div className="flex w-full flex-col gap-3 md:flex-row md:items-center">
      <p className="m-0 min-w-0 flex-1 type-body-sm text-muted-foreground empty:hidden">{note}</p>
      <div className="flex justify-end gap-2 md:ml-auto">
        <Button variant="secondary" disabled={adding} onClick={close}>
          {added.length === 0
            ? t("justSayIt.cancel")
            : chosen.length === 0
              ? t("justSayIt.done")
              : t("justSayIt.leaveRest", { count: chosen.length })}
        </Button>
        <Button
          className="max-md:flex-1"
          loading={adding}
          disabled={!online || chosen.length === 0 || blocked !== undefined || listsPending}
          onClick={() => {
            void add();
          }}
        >
          {failed ? t("justSayIt.tryAgain") : t("justSayIt.add", { count: chosen.length })}
        </Button>
      </div>
    </div>
  );

  const shared = {
    title,
    description: (
      <span className="line-clamp-4 wrap-anywhere">{t("justSayIt.quoted", { sentence })}</span>
    ),
    closeLabel: t("justSayIt.close"),
    initialFocus: list,
    onClose: () => {
      if (!adding) close();
    },
  };
  const body = (
    <>
      <p role="status" className="sr-only">
        {adding ? t("justSayIt.adding") : failed ? title : ""}
      </p>
      <fieldset disabled={adding} className="m-0 min-w-0 border-0 p-0">
        <ul
          ref={list}
          tabIndex={-1}
          aria-label={title}
          className="m-0 list-none overflow-hidden rounded-lg border border-solid border-border p-0 outline-none"
        >
          {entries.map((entry) => (
            <SuggestionRow
              key={entry.id}
              entry={entry}
              lists={lists}
              onChange={(changes) => {
                change(entry.id, changes);
              }}
            />
          ))}
        </ul>
      </fieldset>
    </>
  );

  return wide ? (
    <Dialog {...shared} width={600} actions={actions}>
      {body}
    </Dialog>
  ) : (
    <Drawer {...shared} placement="bottom" footer={actions}>
      {body}
    </Drawer>
  );
}
