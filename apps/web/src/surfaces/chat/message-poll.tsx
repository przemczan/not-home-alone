import {
  problemTypes,
  shownMemberColour,
  type ChatPoll,
  type ChatPollOption,
} from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Button,
  Dialog,
  Drawer,
  Icon,
  Menu,
  Poll,
  useMediaQuery,
  useToast,
  cn,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useClosePoll, useVoteInPoll } from "../../api/chat.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useNewEvent } from "../../shell/new-event/use-new-event.ts";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { optionParts, optionText } from "./poll-option-text.ts";
import type { ChatMembers } from "./use-chat-members.ts";

/** Everyone who voted, each once however many options they chose. */
function votersOf(poll: ChatPoll): ReadonlySet<string> {
  return new Set(poll.options.flatMap((option) => option.memberIds));
}

/** The options with the most votes, several on a tie; none without a vote. */
function winnersOf(poll: ChatPoll): readonly ChatPollOption[] {
  const most = Math.max(...poll.options.map((option) => option.memberIds.length));
  return most === 0 ? [] : poll.options.filter((option) => option.memberIds.length === most);
}

/** An option's voters in the order they show: the viewer, then the others as they voted. */
function viewerFirst(memberIds: readonly string[], viewerId: string | undefined): string[] {
  return memberIds.toSorted((a, b) => Number(b === viewerId) - Number(a === viewerId));
}

/** Votes at a press: adds the option or takes it back, in place of any other in a poll of one choice. */
function useToggleVote(
  conversationId: string,
  messageId: string,
  poll: ChatPoll,
  viewerId: string | undefined,
): (optionId: string) => void {
  const { t } = useTranslation("chat");
  const toast = useToast();
  const vote = useVoteInPoll(conversationId, viewerId);
  return (optionId) => {
    const chosen = poll.options
      .filter((option) => viewerId !== undefined && option.memberIds.includes(viewerId))
      .map((option) => option.id);
    const others = poll.several ? chosen.filter((id) => id !== optionId) : [];
    const optionIds = chosen.includes(optionId) ? others : [...others, optionId];
    // A vote takes no confirmation, so a failure shows as a toast; mutateAsync, as mutate's
    // callbacks follow only the latest of several votes in flight.
    void vote.mutateAsync({ messageId, optionIds }).catch((error: unknown) => {
      toast.show({
        tone: "danger",
        title:
          problemTypeOf(error) === problemTypes.pollClosed
            ? t("poll.closedMeanwhile")
            : t(commonErrorKey(error), { ns: "common" }),
      });
    });
  };
}

/**
 * A message's poll: its options with their votes, which the viewer gives and takes back with a
 * press where they may, and once closed its winners. Its author closes it here, everyone else who
 * may in the message's menu.
 */
export function MessagePoll({
  conversationId,
  messageId,
  question,
  poll,
  own,
  members,
  onShowVoters,
  onClosePoll,
}: {
  readonly conversationId: string;
  readonly messageId: string;
  readonly question: string;
  readonly poll: ChatPoll;
  /** Whether the viewer asked it. */
  readonly own: boolean;
  readonly members: ChatMembers;
  readonly onShowVoters: () => void;
  readonly onClosePoll: () => void;
}) {
  const { t, i18n } = useTranslation("chat");
  const { viewerId } = members;
  const toggle = useToggleVote(conversationId, messageId, poll, viewerId);
  const closed = poll.closed !== null;
  const voterCount = votersOf(poll).size;
  const winners = closed ? winnersOf(poll) : [];
  const voted = t("poll.voted", { count: voterCount });

  function status(): string {
    if (!closed) return t(poll.several ? "poll.severalChoices" : "poll.oneChoice");
    if (winners.length === 0) return t("poll.closedNoVotes");
    return t(winners.length > 1 ? "poll.closedTie" : "poll.closed");
  }

  const options = poll.options.map((option) => {
    const parts = optionParts(poll.kind, option.value, i18n.language);
    const voterIds = viewerFirst(option.memberIds, viewerId);
    const names = voterIds.map((id) => (id === viewerId ? t("messages.you") : members.nameOf(id)));
    const winner = winners.includes(option);
    const text = {
      option: parts.join(" "),
      votes: t("poll.votes", { count: voterIds.length }),
    };
    const label =
      names.length === 0
        ? t("poll.option", text)
        : t("poll.optionVoters", { ...text, names: names.join(", ") });
    return {
      id: option.id,
      label:
        poll.kind === "text"
          ? option.value
          : parts.map((part, index) => [
              index === 0 ? null : " ",
              // A time stays whole; a date may wrap, as with its year it is wider than a phone's row.
              <span key={part} className={cn(index > 0 && "whitespace-nowrap")}>
                {part}
              </span>,
            ]),
      accessibleLabel: winner ? t("poll.winner", { option: label }) : label,
      voters: voterIds.map((id) => {
        const member = members.memberOf(id);
        return {
          id,
          name: member?.displayName ?? members.nameOf(id),
          ...(member === undefined ? {} : { color: shownMemberColour(member) }),
          ...(member === undefined || member.avatarUrl === null ? {} : { src: member.avatarUrl }),
        };
      }),
      chosen: viewerId !== undefined && option.memberIds.includes(viewerId),
      winner,
    };
  });

  return (
    <Poll
      question={question}
      status={status()}
      several={poll.several}
      closed={closed}
      options={options}
      voterCount={voterCount}
      {...(poll.can.vote ? { onToggle: toggle } : {})}
      {...(voterCount === 0
        ? { voted: t(closed ? "poll.nobodyVoted" : "poll.noVotes") }
        : { voted, onShowVoters, showVotersLabel: t("poll.whoVotedCount", { voted }) })}
      {...(own && poll.can.close
        ? {
            action: (
              <Button variant="secondary" onClick={onClosePoll}>
                {t("poll.close")}
              </Button>
            ),
          }
        : {})}
      {...(poll.kind !== "text" && winners.length > 0
        ? { action: <MakeEvent question={question} poll={poll} winners={winners} /> }
        : {})}
    />
  );
}

/**
 * Opens another module's new event form with a closed date poll's winner and its question, while
 * one offers it (docs/modules/decisions/0020-new-event-through-the-shell.md); on a tie the member
 * picks which date.
 */
function MakeEvent({
  question,
  poll,
  winners,
}: {
  readonly question: string;
  readonly poll: ChatPoll;
  readonly winners: readonly ChatPollOption[];
}) {
  const { t, i18n } = useTranslation("chat");
  const navigate = useNavigate();
  const newEvent = useNewEvent();
  const [winner, ...tied] = winners;
  if (newEvent === undefined || winner === undefined) return null;
  const make = (start: string) => {
    void navigate(newEvent.target({ title: question, start }));
  };
  const icon = <Icon name={newEvent.icon} size={16} />;
  if (tied.length === 0) {
    return (
      <Button
        variant="secondary"
        iconLeft={icon}
        onClick={() => {
          make(winner.value);
        }}
      >
        {t(newEvent.labelKey)}
      </Button>
    );
  }
  return (
    <Menu
      width={240}
      items={[
        { heading: t("poll.pickDate") },
        ...winners.map(({ value }) => ({
          label: optionText(poll.kind, value, i18n.language),
          icon: <Icon name={newEvent.icon} size={14} />,
          onSelect: () => {
            make(value);
          },
        })),
      ]}
      trigger={
        <Button
          variant="secondary"
          iconLeft={icon}
          iconRight={<Icon name="chevron-down" size={14} />}
        >
          {t(newEvent.labelKey)}
        </Button>
      }
    />
  );
}

/** Who voted for each option: a dialog, or a sheet on a phone. */
export function WhoVoted({
  question,
  poll,
  members,
  onClose,
}: {
  readonly question: string;
  readonly poll: ChatPoll;
  readonly members: ChatMembers;
  readonly onClose: () => void;
}) {
  const { t, i18n } = useTranslation("chat");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const shared = {
    open: true,
    title: t("poll.whoVoted"),
    description: question,
    closeLabel: t("dialog.close"),
    onClose,
  };
  const options = (
    <div className="flex flex-col gap-4">
      {poll.options.map((option) => (
        <section
          key={option.id}
          className="not-first:border-0 not-first:border-t not-first:border-solid not-first:border-border not-first:pt-4"
        >
          <h3 className="m-0 flex justify-between gap-3 pb-1 type-card-title text-foreground">
            <span className="min-w-0 wrap-anywhere">
              {optionText(poll.kind, option.value, i18n.language)}
            </span>
            <span className="type-label text-muted-foreground tabular-nums">
              {option.memberIds.length}
            </span>
          </h3>
          {option.memberIds.length === 0 ? (
            <p className="m-0 type-body-sm text-subtle-foreground">{t("poll.noVotesForOption")}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {viewerFirst(option.memberIds, members.viewerId).map((id) => (
                <Voter key={id} memberId={id} members={members} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
  return wide ? (
    <Dialog {...shared}>{options}</Dialog>
  ) : (
    <Drawer {...shared} placement="bottom">
      {options}
    </Drawer>
  );
}

function Voter({
  memberId,
  members,
}: {
  readonly memberId: string;
  readonly members: ChatMembers;
}) {
  const { t } = useTranslation("chat");
  const member = members.memberOf(memberId);
  const name = members.nameOf(memberId);
  return (
    <li className="flex min-h-row items-center gap-3">
      <Avatar
        // Initials from the plain name, never from the removed mark.
        name={member?.displayName ?? name}
        {...(member === undefined ? {} : { color: shownMemberColour(member) })}
        {...(member === undefined || member.avatarUrl === null ? {} : { src: member.avatarUrl })}
      />
      <span className="min-w-0 flex-1 type-body text-foreground">
        {name}
        {memberId === members.viewerId ? (
          <span className="type-body-sm text-muted-foreground"> ({t("reactions.you")})</span>
        ) : null}
      </span>
    </li>
  );
}

/** Closes a message's poll for good once the member confirms. */
export function ClosePollDialog({
  conversationId,
  messageId,
  onClose,
}: {
  readonly conversationId: string;
  readonly messageId: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const closePoll = useClosePoll(conversationId);
  return (
    <Dialog
      open
      title={t("poll.closeTitle")}
      description={t("poll.closeBody")}
      closeLabel={t("dialog.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </Button>
          <Button
            loading={closePoll.isPending}
            onClick={() => {
              closePoll.mutate(messageId, { onSuccess: onClose });
            }}
          >
            {t("poll.close")}
          </Button>
        </>
      }
    >
      {closePoll.isError ? (
        <Alert tone="danger">{t(commonErrorKey(closePoll.error), { ns: "common" })}</Alert>
      ) : null}
    </Dialog>
  );
}
