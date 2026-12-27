import type { Member, SuggestedPerson } from "@nothomealone/contracts";
import { Button, cn, Icon, IconButton, type IconName } from "@nothomealone/design-system";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../../api/members.ts";
import { useSession } from "../../../api/session.ts";
import { amountOf } from "../../../shell/item-amount.ts";
import { DraftFields, ListField } from "./draft-fields.tsx";
import { eventWhen, taskDue } from "./draft-text.ts";
import {
  fieldErrorsOf,
  newItemOf,
  titleOf,
  unclearPersonOf,
  withPersonChosen,
  type Draft,
} from "./drafts.ts";
import { ChooseAssignee, ChooseParticipant } from "./person-chips.tsx";
import { listFor, type ListsToAddTo } from "./use-lists-to-add-to.ts";

/** A suggestion on screen. */
export interface Entry {
  /** Its own id, and a shopping item's once added, so trying again never adds a second one. */
  readonly id: string;
  readonly draft: Draft;
  readonly leftOut: boolean;
  /** Whether its fields show. */
  readonly open: boolean;
  /** Why it couldn't be added, until it is tried again. */
  readonly failure: string | undefined;
}

const icons: Record<Draft["kind"], IconName> = {
  event: "calendar",
  "shopping-item": "shopping-cart",
  task: "list-checks",
};

/** The member a name stands for, as the family knows them. */
function useNameOf(): (person: SuggestedPerson) => string {
  const members = useMembers().data?.members;
  return (person) => members?.find(({ id }) => id === person.memberId)?.displayName ?? person.name;
}

/** What a suggestion would add, under its title. */
function useSummary(draft: Draft, lists: ListsToAddTo): string {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const nameOf = useNameOf();
  switch (draft.kind) {
    case "event": {
      const people = draft.people.filter(({ memberId }) => memberId !== null).map(nameOf);
      return [eventWhen(draft, t, i18n.language), draft.place, people.join(", ")]
        .filter((part) => part !== "")
        .join(" · ");
    }
    case "shopping-item":
      return listFor(draft, lists.lists)?.name ?? "";
    default: {
      const { person } = draft;
      const isOwn = session.data?.signedIn === true && person?.memberId === session.data.member.id;
      const who =
        person === null
          ? t("justSayIt.forAnyone")
          : person.memberId === null
            ? undefined
            : isOwn
              ? t("justSayIt.forYou")
              : t("justSayIt.forName", { name: nameOf(person) });
      return [who, taskDue(draft, t, i18n.language)]
        .filter((part) => part !== undefined)
        .join(", ");
    }
  }
}

function useShownTitle(draft: Draft): string {
  const { t, i18n } = useTranslation("shopping-list");
  if (draft.kind !== "shopping-item") return titleOf(draft);
  const { name, quantity = 1, unit = null } = newItemOf(draft);
  return [name, amountOf({ quantity, unit }, t, i18n.language)]
    .filter((part) => part !== "")
    .join(", ");
}

/** The members of the name in full, or else those with it as their first name, as the server does. */
function namesakesOf(name: string, members: readonly Member[]): readonly Member[] {
  const isTheName = (written = "") =>
    written.localeCompare(name, "en", { sensitivity: "base" }) === 0;
  const inFull = members.filter(({ displayName }) => isTheName(displayName));
  return inFull.length > 0
    ? inFull
    : members.filter(({ displayName }) => isTheName(displayName.split(" ")[0]));
}

/** Asks who a name in the sentence stands for, and says why it doesn't stand for one member. */
function PersonQuestion({
  draft,
  onChange,
}: {
  readonly draft: Draft;
  readonly onChange: (draft: Draft) => void;
}) {
  const { t } = useTranslation();
  const members = useMembers().data?.members ?? [];
  const person = unclearPersonOf(draft);
  if (person === undefined || draft.kind === "shopping-item") return null;
  const namesakes = namesakesOf(person.name, members).length;
  // The only member of that name is left to choose when the module isn't theirs to see.
  const why =
    namesakes === 0 ? "unknownPerson" : namesakes === 1 ? "notAllowedPerson" : "unclearPerson";
  const question = [
    t(`justSayIt.${why}`, { name: person.name }),
    t(draft.kind === "task" ? "justSayIt.whoIsItFor" : "justSayIt.whoTakesPart"),
  ].join(" ");
  const choose = (chosen: SuggestedPerson | null) => {
    onChange(withPersonChosen(draft, chosen));
  };
  return (
    <>
      <p className="m-0 type-body-sm text-warning-foreground">{question}</p>
      {draft.kind === "task" ? (
        <ChooseAssignee label={question} onChoose={choose} />
      ) : (
        <ChooseParticipant label={question} onChoose={choose} />
      )}
    </>
  );
}

/** The list an item goes on, or why there is none to choose, with the way out. */
function ListChoice({
  entry,
  lists,
  onChange,
}: {
  readonly entry: Entry;
  readonly lists: ListsToAddTo;
  readonly onChange: (draft: Draft) => void;
}) {
  const { t } = useTranslation();
  const { draft } = entry;
  if (draft.kind !== "shopping-item") return null;
  if (lists.failed) {
    return (
      <p className="m-0 flex flex-wrap items-center gap-2 type-body-sm text-destructive-text">
        {t("justSayIt.listsFailed")}
        <Button variant="secondary" onClick={lists.reload}>
          {t("justSayIt.tryAgain")}
        </Button>
      </p>
    );
  }
  if (lists.lists === undefined) return null;
  if (lists.lists.length === 0) {
    return (
      <p className="m-0 type-body-sm text-warning-foreground">
        {t("justSayIt.noLists")}{" "}
        {/* A tab of its own, so the suggestions are still here once the list is made. */}
        <a href="/shopping-list" target="_blank" rel="noreferrer" className="text-foreground">
          {t("justSayIt.makeList")}
        </a>
      </p>
    );
  }
  const shows =
    entry.open || entry.failure !== undefined || listFor(draft, lists.lists) === undefined;
  return shows ? <ListField draft={draft} lists={lists.lists} onChange={onChange} /> : null;
}

/**
 * One suggestion: what it would add, buttons to change it or leave it out, and whatever the member
 * still has to choose. One left out stays, struck through, to be put back.
 */
export function SuggestionRow({
  entry,
  lists,
  onChange,
}: {
  readonly entry: Entry;
  readonly lists: ListsToAddTo;
  readonly onChange: (changes: Partial<Entry>) => void;
}) {
  const { t } = useTranslation();
  const { draft, leftOut, open, failure } = entry;
  const title = useShownTitle(draft);
  const summary = useSummary(draft, lists);
  const changeButton = useRef<HTMLButtonElement>(null);
  // The button pressed goes away, so the one in its place takes the focus; none does at first.
  const [touched, setTouched] = useState(false);
  const change = (changes: Partial<Entry>) => {
    setTouched(true);
    onChange(changes);
  };
  const changeDraft = (next: Draft) => {
    onChange({ draft: next });
  };

  let extra: ReactNode = null;
  if (!leftOut) {
    extra = (
      <div className="flex flex-col gap-3 pr-1.5 empty:hidden sm:pl-13">
        {failure === undefined ? null : (
          <p className="m-0 type-body-sm text-destructive-text">{failure}</p>
        )}
        <PersonQuestion
          draft={draft}
          onChange={(next) => {
            changeDraft(next);
            changeButton.current?.focus();
          }}
        />
        {open ? <DraftFields draft={draft} onChange={changeDraft} /> : null}
        <ListChoice entry={entry} lists={lists} onChange={changeDraft} />
        {open ? (
          <Button
            variant="secondary"
            className="self-start"
            disabled={Object.keys(fieldErrorsOf(draft)).length > 0}
            onClick={() => {
              change({ open: false });
            }}
          >
            {t("justSayIt.done")}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-3 border-t border-solid border-border py-3 pr-2 pl-3.5 first:border-t-0",
        leftOut && "bg-muted",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "mt-0.5 grid size-10 flex-none place-items-center rounded-md bg-muted text-muted-foreground",
            leftOut && "opacity-60",
          )}
        >
          <Icon name={icons[draft.kind]} size={16} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="type-body-sm text-subtle-foreground">
            {t(`justSayIt.kinds.${draft.kind}`)}
          </span>
          {open && !leftOut ? null : (
            <>
              <span
                className={cn(
                  "type-body font-medium text-foreground wrap-anywhere",
                  leftOut && "text-muted-foreground line-through",
                )}
              >
                {title}
              </span>
              <span className="type-body-sm text-muted-foreground wrap-anywhere">{summary}</span>
            </>
          )}
        </div>
        {leftOut ? (
          <Button
            variant="ghost"
            autoFocus={touched}
            iconLeft={<Icon name="undo-2" size={16} />}
            aria-label={t("justSayIt.putBackNamed", { title })}
            className="self-center"
            onClick={() => {
              change({ leftOut: false });
            }}
          >
            {t("justSayIt.putBack")}
          </Button>
        ) : (
          <div className="flex flex-none">
            {open ? null : (
              <IconButton
                ref={changeButton}
                autoFocus={touched}
                label={t("justSayIt.change", { title })}
                icon={<Icon name="pencil" size={16} />}
                onClick={() => {
                  change({ open: true });
                }}
              />
            )}
            <IconButton
              label={t("justSayIt.leaveOut", { title })}
              icon={<Icon name="x" />}
              onClick={() => {
                change({ leftOut: true, open: false });
              }}
            />
          </div>
        )}
      </div>
      {extra}
    </li>
  );
}
