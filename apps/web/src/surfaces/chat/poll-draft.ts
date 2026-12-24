import { POLL_OPTIONS_MIN, type NewChatPoll, type PollKind } from "@nothomealone/contracts";

/** One option being written: its text, or its day and time, as its fields give them. */
export interface PollRow {
  /** A stable key, as rows are added and removed. */
  readonly id: string;
  readonly text: string;
  /** `YYYY-MM-DD`, or empty. */
  readonly date: string;
  /** `HH:mm`, or empty. */
  readonly time: string;
}

/** A new poll as the form holds it; each kind keeps its own rows while the member switches. */
export interface PollDraft {
  readonly question: string;
  readonly kind: PollKind;
  /** The switch as the member set it; undefined until they do, when the kind decides. */
  readonly several: boolean | undefined;
  readonly rows: Readonly<Record<PollKind, readonly PollRow[]>>;
}

/** What is wrong with a row: the same option as one before it, or a day without a time or a time without a day. */
export type PollRowError = "twice" | "needsDayAndTime";

export interface PollDraftErrors {
  readonly question: boolean;
  /** Fewer than two options are filled in. */
  readonly tooFew: boolean;
  readonly rows: ReadonlyMap<string, PollRowError>;
}

export const noErrors: PollDraftErrors = { question: false, tooFew: false, rows: new Map() };

export function emptyRow(): PollRow {
  return { id: crypto.randomUUID(), text: "", date: "", time: "" };
}

function emptyRows(): PollRow[] {
  return Array.from({ length: POLL_OPTIONS_MIN }, emptyRow);
}

export function emptyDraft(): PollDraft {
  return {
    question: "",
    kind: "text",
    several: undefined,
    rows: { text: emptyRows(), days: emptyRows(), "days-with-times": emptyRows() },
  };
}

/** Several dates usually suit a member, so date polls allow several choices unless switched off. */
export function allowsSeveral(draft: PollDraft): boolean {
  return draft.several ?? draft.kind !== "text";
}

/** The row added after `last`: for dates, the day after it at the same time. */
export function rowAfter(last: PollRow | undefined): PollRow {
  if (last === undefined || last.date === "") return emptyRow();
  const day = new Date(`${last.date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return { ...emptyRow(), date: day.toISOString().slice(0, 10), time: last.time };
}

/** The option a row makes, as the server stores it; undefined for an empty or half-filled one. */
function optionOf(kind: PollKind, { text, date, time }: PollRow): string | undefined {
  if (kind === "text") return text.trim() === "" ? undefined : text.trim();
  if (date === "") return undefined;
  if (kind === "days") return date;
  return time === "" ? undefined : `${date}T${time}`;
}

/**
 * The poll a draft makes, or what is wrong with it. Empty rows are left out; a half-filled one is
 * an error, so no option the member began goes missing.
 */
export function checkedPoll(
  draft: PollDraft,
):
  { readonly question: string; readonly poll: NewChatPoll } | { readonly errors: PollDraftErrors } {
  const { kind } = draft;
  const question = draft.question.trim();
  const options: string[] = [];
  const seen = new Set<string>();
  const rows = new Map<string, PollRowError>();
  for (const row of draft.rows[kind]) {
    const option = optionOf(kind, row);
    if (option === undefined) {
      const halfFilled = kind === "days-with-times" && (row.date !== "" || row.time !== "");
      if (halfFilled) rows.set(row.id, "needsDayAndTime");
      continue;
    }
    // As the server compares them, whatever the case.
    if (seen.has(option.toLowerCase())) rows.set(row.id, "twice");
    seen.add(option.toLowerCase());
    options.push(option);
  }
  // A row's own error comes first: mending it may be all that is missing.
  const tooFew = rows.size === 0 && options.length < POLL_OPTIONS_MIN;
  if (question === "" || tooFew || rows.size > 0) {
    return { errors: { question: question === "", tooFew, rows } };
  }
  return { question, poll: { kind, several: allowsSeveral(draft), options } };
}
