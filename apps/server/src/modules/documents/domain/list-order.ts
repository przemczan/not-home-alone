import { monthsFrom } from "./calendar-day.ts";

interface ListedDocument {
  readonly id: string;
  readonly title: string;
  readonly expiresOn: string | null;
}

/** Whether the document expired over a month before `today`, so it lists last. */
export function expiredLongAgo(expiresOn: string, today: string): boolean {
  // A month after December 9999 has a fifth digit in its year, which no longer compares as text.
  return expiresOn < today && monthsFrom(expiresOn, 1) < today;
}

/** Whether the Today card lists it: from a month before its date until a month after it. */
export function expiresSoonOrJustExpired(expiresOn: string, today: string): boolean {
  return monthsFrom(expiresOn, -1) <= today && !expiredLongAgo(expiresOn, today);
}

/**
 * The list by what expires next (docs/documents/spec.md, Finding a document): the documents still
 * valid or expired within the last month, the earliest date first; those without a date, by title;
 * then those that expired longer ago, the latest date first.
 */
export function inListOrder<Listed extends ListedDocument>(
  documents: readonly Listed[],
  today: string,
  language: string,
): Listed[] {
  const titles = new Intl.Collator(language);
  const byTitle = (one: Listed, other: Listed): number =>
    titles.compare(one.title, other.title) || compareText(one.id, other.id);
  const groupOf = ({ expiresOn }: Listed): number => {
    if (expiresOn === null) return 1;
    return expiredLongAgo(expiresOn, today) ? 2 : 0;
  };
  return documents.toSorted((one, other) => {
    const group = groupOf(one);
    const byGroup = group - groupOf(other);
    if (byGroup !== 0) return byGroup;
    const byDate = compareText(one.expiresOn ?? "", other.expiresOn ?? "");
    return (group === 2 ? -byDate : byDate) || byTitle(one, other);
  });
}

function compareText(one: string, other: string): number {
  if (one === other) return 0;
  return one < other ? -1 : 1;
}
