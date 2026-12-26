import { shownMemberColour, type SuggestedPerson } from "@nothomealone/contracts";
import { Avatar, Checkbox, cn } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCalendarParticipants } from "../../../api/calendar.ts";
import { useMembers } from "../../../api/members.ts";
import { useTaskAssignees } from "../../../api/tasks.ts";
import type { EventDraft } from "./drafts.ts";

/** Someone an event or a task may be for. */
interface Person {
  readonly memberId: string;
  readonly displayName: string;
}

const chipClasses =
  "inline-flex min-h-control-md items-center gap-2 rounded-full border border-solid border-border-strong bg-card pr-3.5 pl-3";

function Chips({
  label,
  failed,
  children,
}: {
  readonly label: string;
  readonly failed: boolean;
  readonly children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {children}
      {failed ? (
        <p className="m-0 w-full type-body-sm text-destructive-text">
          {t("justSayIt.peopleFailed")}
        </p>
      ) : null}
    </div>
  );
}

function PersonLabel({ person }: { readonly person: Person }) {
  const member = useMembers().data?.members.find(({ id }) => id === person.memberId);
  return (
    <span className="inline-flex items-center gap-2">
      {/* The name beside it says who it is. */}
      <span aria-hidden="true" className="inline-flex">
        <Avatar
          name={person.displayName}
          size="sm"
          {...(member === undefined ? {} : { color: shownMemberColour(member) })}
          {...(member === undefined || member.avatarUrl === null ? {} : { src: member.avatarUrl })}
        />
      </span>
      {person.displayName}
    </span>
  );
}

/** Buttons that choose who a name in the sentence stands for, or nobody. */
function PersonButtons({
  people,
  failed,
  label,
  noneLabel,
  onChoose,
}: {
  readonly people: readonly Person[] | undefined;
  readonly failed: boolean;
  readonly label: string;
  readonly noneLabel: string;
  readonly onChoose: (person: SuggestedPerson | null) => void;
}) {
  const buttonClasses = cn(
    chipClasses,
    "cursor-pointer type-label text-foreground transition-colors duration-fast ease-out enabled:hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50",
  );
  return (
    <Chips label={label} failed={failed}>
      <button
        type="button"
        className={buttonClasses}
        onClick={() => {
          onChoose(null);
        }}
      >
        {noneLabel}
      </button>
      {people?.map((person) => (
        <button
          key={person.memberId}
          type="button"
          className={buttonClasses}
          onClick={() => {
            onChoose({ name: person.displayName, memberId: person.memberId });
          }}
        >
          <PersonLabel person={person} />
        </button>
      ))}
    </Chips>
  );
}

interface ChoosePersonProps {
  readonly label: string;
  readonly onChoose: (person: SuggestedPerson | null) => void;
}

export function ChooseParticipant(props: ChoosePersonProps) {
  const { t } = useTranslation();
  const query = useCalendarParticipants();
  return (
    <PersonButtons
      {...props}
      people={query.data?.participants}
      failed={query.isError}
      noneLabel={t("justSayIt.nobody")}
    />
  );
}

export function ChooseAssignee(props: ChoosePersonProps) {
  const { t } = useTranslation();
  const query = useTaskAssignees();
  return (
    <PersonButtons
      {...props}
      people={query.data?.assignees}
      failed={query.isError}
      noneLabel={t("justSayIt.anyone")}
    />
  );
}

/** Who takes part in an event, any number of them. */
export function ParticipantChips({
  people,
  onChange,
}: {
  readonly people: EventDraft["people"];
  readonly onChange: (people: EventDraft["people"]) => void;
}) {
  const { t } = useTranslation();
  const query = useCalendarParticipants();
  const offered = query.data?.participants ?? [];
  // Someone named who may not take part stays a choice, so they can be taken off.
  const others = people.flatMap(({ name, memberId }) =>
    memberId === null || offered.some((person) => person.memberId === memberId)
      ? []
      : [{ memberId, displayName: name }],
  );
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span aria-hidden="true" className="type-label text-foreground">
        {t("justSayIt.fields.who")}
      </span>
      <Chips label={t("justSayIt.fields.who")} failed={query.isError}>
        {[...offered, ...others].map((person) => (
          <Checkbox
            key={person.memberId}
            label={<PersonLabel person={person} />}
            className={cn(chipClasses, "has-data-[state=checked]:border-foreground")}
            checked={people.some(({ memberId }) => memberId === person.memberId)}
            onChange={(chosen) => {
              onChange(
                chosen
                  ? [...people, { name: person.displayName, memberId: person.memberId }]
                  : people.filter(({ memberId }) => memberId !== person.memberId),
              );
            }}
          />
        ))}
      </Chips>
    </div>
  );
}
