import { Avatar, Checkbox } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import type { Person } from "./use-people.ts";

/**
 * Members to tick, under a name for the whole list. One ticked before whose permission on
 * Documents is none stays ticked and says so, as they see the document again once it is raised.
 */
export function MemberChecks({
  label,
  members,
  picked,
  onChange,
}: {
  readonly label: string;
  readonly members: readonly Person[];
  readonly picked: readonly string[];
  readonly onChange: (picked: readonly string[]) => void;
}) {
  const { t } = useTranslation("documents");
  return (
    <ul
      aria-label={label}
      className="m-0 flex list-none flex-col rounded-md border border-solid border-border p-0"
    >
      {members.map((member) => (
        <li
          key={member.id}
          className="flex items-center gap-3 border-t border-solid border-border px-3 py-2 first:border-t-0"
        >
          <Checkbox
            className="min-w-0 flex-1"
            checked={picked.includes(member.id)}
            label={member.isYou ? t("sees.you") : member.name}
            description={member.hasAccess ? undefined : t("sharing.noAccess")}
            onChange={(checked) => {
              onChange(
                checked
                  ? [...picked, member.id]
                  : picked.filter((memberId) => memberId !== member.id),
              );
            }}
          />
          <PersonAvatar person={member} />
        </li>
      ))}
    </ul>
  );
}

/** A member's avatar beside their name, which says who it is. */
export function PersonAvatar({ person }: { readonly person: Person }) {
  return (
    <span aria-hidden="true" className="flex-none">
      <Avatar
        name={person.name}
        size="md"
        {...(person.src === undefined ? {} : { src: person.src })}
        {...(person.color === undefined ? {} : { color: person.color })}
      />
    </span>
  );
}

/** Those of `candidates`, then those ticked before who aren't among them, so none is dropped. */
export function withPicked(
  candidates: readonly Person[],
  pickedBefore: readonly string[],
  person: (memberId: string) => Person,
): readonly Person[] {
  const others = pickedBefore.filter((id) => candidates.every((candidate) => candidate.id !== id));
  return [...candidates, ...others.map(person)];
}
