import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { clickable } from "../../lib/interactive.ts";
import { AvatarStack, type AvatarStackMember } from "../AvatarStack/index.ts";
import { Icon } from "../Icon/index.ts";
import { ProgressBar } from "../ProgressBar/index.ts";

/** One member who voted for an option, as `AvatarStack` shows them. */
export type PollVoter = AvatarStackMember;

/** One option of a `Poll`. */
export interface PollOption {
  /** A stable key, given to `onToggle`. */
  id: string;
  /** The text shown; a date keeps its time in a nowrap span, so the time never breaks. */
  label: React.ReactNode;
  /** The row's whole accessible name, such as "Pizza, 2 votes: Oskar, Zosia". */
  accessibleLabel: string;
  /** Who voted for it, in the order shown. */
  voters: readonly PollVoter[];
  /** Whether the viewer chose it. */
  chosen: boolean;
  /**
   * One of the most voted options of a closed poll; an open poll doesn't show it.
   * @defaultValue false
   */
  winner?: boolean;
}

export interface PollProps {
  /** The question, which names the group; it isn't shown, as the message's text above is it. */
  question: string;
  /** The line at the top, such as "Poll · one choice" or "Poll closed". */
  status: string;
  /**
   * Members can choose several options: the controls are boxes, not circles.
   * @defaultValue false
   */
  several?: boolean;
  /**
   * No more votes: a lock at the top, the winners marked, and the viewer's own votes not.
   * @defaultValue false
   */
  closed?: boolean;
  /** The options, in the order shown; they never move as votes come in. */
  options: readonly PollOption[];
  /** How many different members voted; each option's bar is its voters over this. */
  voterCount: number;
  /**
   * Called with an option's id when it is pressed: the caller adds or takes back the viewer's
   * vote. Without it, and in a closed poll, the options are rows to read, not buttons.
   */
  onToggle?: (optionId: string) => void;
  /** The text at the foot, such as "3 voted" or "No votes yet". */
  voted: string;
  /** Makes the text at the foot a button, such as to show who voted. */
  onShowVoters?: () => void;
  /** That button's accessible name, such as "Who voted: 3 voted"; `voted` without it. */
  showVotersLabel?: string;
  /** Placed at the end of the foot, usually a secondary `Button` or a `Menu`. */
  action?: React.ReactNode;
  className?: string;
}

/** The circle (one choice) or box (several) of an option that can be voted for. */
function Control({ several, chosen }: { several: boolean; chosen: boolean }) {
  const shown = cn("transition-opacity duration-fast ease-out", !chosen && "opacity-0");
  return (
    <span
      className={cn(
        "mt-0.5 grid size-5 flex-none place-items-center border border-solid bg-card text-brand-foreground shadow-xs transition-colors duration-fast ease-out",
        several ? "rounded-xs" : "rounded-full",
        chosen ? "border-indicator" : "border-input",
        several && chosen && "bg-indicator",
      )}
    >
      {several ? (
        <Icon name="check" size={14} strokeWidth={3} className={shown} />
      ) : (
        <span className={cn("size-2.5 rounded-full bg-indicator", shown)} />
      )}
    </span>
  );
}

/**
 * The card of a poll in a chat message (ChatMessage's `poll`): a line saying what kind it is, one
 * row per option with who voted, the count and a bar, then how many voted and an action. While the
 * viewer may vote each row is a toggle button (`aria-pressed`), not a radio, since a second press
 * takes the vote back; their own is in Ember. A closed poll marks its winners in the success
 * colour. It takes ready-made texts and holds no state.
 *
 * @example
 * <Poll question="Pizza or sushi?" status="Poll · one choice" voterCount={2} voted="2 voted"
 *   options={[
 *     { id: "1", label: "Pizza", accessibleLabel: "Pizza, 2 votes: You, Jan", voters, chosen: true },
 *     { id: "2", label: "Sushi", accessibleLabel: "Sushi, 0 votes", voters: [], chosen: false },
 *   ]}
 *   onToggle={vote} onShowVoters={openVoters} showVotersLabel="Who voted: 2 voted"
 *   action={<Button variant="secondary">Close the poll</Button>} />
 */
export function Poll({
  question,
  status,
  several = false,
  closed = false,
  options,
  voterCount,
  onToggle,
  voted,
  onShowVoters,
  showVotersLabel,
  action,
  className,
}: PollProps) {
  const vote = closed ? undefined : onToggle;
  const hasWinner = closed && options.some((option) => option.winner === true);
  return (
    <div
      role="group"
      aria-label={question}
      className={cn(
        "max-w-120 rounded-lg border border-solid border-border bg-card shadow-xs",
        className,
      )}
    >
      <p className="m-0 flex items-center gap-1.5 px-4 pt-3 pb-1 type-label text-muted-foreground">
        <Icon name={closed ? "lock" : "chart-bar-decreasing"} />
        {status}
      </p>
      <ul className="m-0 flex list-none flex-col gap-0.5 px-1 py-0">
        {options.map((option) => {
          const mine = option.chosen && !closed;
          const won = closed && option.winner === true;
          const row = cn(
            "flex min-h-row-relaxed w-full items-start gap-3 rounded-md px-3 pt-2 pb-2.5 text-left",
            won && "bg-success-subtle",
          );
          const content = (
            <>
              {vote === undefined ? null : <Control several={several} chosen={mine} />}
              {hasWinner ? (
                // Every row keeps the tick's place, so the texts line up.
                <span className="mt-0.5 size-5 flex-none text-success-foreground">
                  {won ? <Icon name="circle-check" size={20} /> : null}
                </span>
              ) : null}
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="flex items-start gap-3">
                  <span
                    className={cn(
                      "min-w-0 flex-1 type-body wrap-anywhere text-foreground",
                      won && "font-semibold",
                    )}
                  >
                    {option.label}
                  </span>
                  <span className="flex h-6 flex-none items-center gap-2">
                    <AvatarStack
                      members={option.voters}
                      label={option.voters.map((voter) => voter.name).join(", ")}
                      // Up to three all show; more show two and "+N", which is no wider.
                      max={option.voters.length > 3 ? 2 : 3}
                      surface={won ? "success" : "card"}
                    />
                    <span
                      className={cn(
                        "min-w-2.5 text-right type-label tabular-nums",
                        won ? "font-semibold text-success-foreground" : "text-muted-foreground",
                      )}
                    >
                      {option.voters.length}
                    </span>
                  </span>
                </span>
                {/* The row's name already says the count. */}
                <span aria-hidden="true" className="block">
                  <ProgressBar
                    value={option.voters.length}
                    max={voterCount}
                    tone={won ? "success" : mine ? "accent" : "neutral"}
                  />
                </span>
              </span>
            </>
          );
          return (
            <li key={option.id} className="relative">
              {vote === undefined ? (
                <>
                  <span className="sr-only">{option.accessibleLabel}</span>
                  <div aria-hidden="true" className={row}>
                    {content}
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  aria-pressed={option.chosen}
                  aria-label={option.accessibleLabel}
                  className={cn(
                    row,
                    clickable,
                    "focus-ring-inset transition-colors duration-fast ease-out hover:bg-accent active:bg-accent-pressed",
                  )}
                  onClick={() => {
                    vote(option.id);
                  }}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 pr-2 pb-2 pl-4">
        {onShowVoters === undefined ? (
          <span className="inline-flex min-h-control-md items-center type-body-sm text-subtle-foreground">
            {voted}
          </span>
        ) : (
          <button
            type="button"
            aria-label={showVotersLabel}
            className={cn(
              "inline-flex min-h-control-md items-center gap-0.5 rounded-sm type-label whitespace-nowrap text-muted-foreground transition-colors duration-fast ease-out hover:text-foreground",
              clickable,
            )}
            onClick={() => {
              onShowVoters();
            }}
          >
            {voted}
            <Icon name="chevron-right" />
          </button>
        )}
        {action === undefined ? null : <div className="ml-auto flex">{action}</div>}
      </div>
    </div>
  );
}
