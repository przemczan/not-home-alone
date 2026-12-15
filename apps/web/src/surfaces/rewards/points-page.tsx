import {
  POINTS_ADJUSTMENT_MAX,
  POINTS_REASON_MAX_LENGTH,
  type PointsEntry,
  type PointsTotal,
} from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Button,
  Card,
  Dialog,
  EmptyState,
  Icon,
  Input,
  PageHeader,
  PageLayout,
  Select,
  useToast,
} from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useAdjustPoints, usePointsHistory, usePointsTotals } from "../../api/rewards.ts";
import { actionErrorText, BackLink, useMemberNameOf } from "./rewards-parts.tsx";
import { mayManagePoints, type RewardsViewer } from "./rewards-rules.ts";
import { useRewardsViewer } from "./use-rewards-viewer.ts";

/**
 * The points: a Child's own total and history; a Parent's every member's totals, the history of
 * the member they choose, and changes by hand.
 */
export function PointsPage() {
  const { t } = useTranslation("rewards");
  const viewer = useRewardsViewer();
  const totals = usePointsTotals();

  return (
    <PageLayout>
      <PageHeader eyebrow={<BackLink />} title={t("points.title")} />
      {totals.isError ? (
        <Alert tone="danger">{t("points.loadFailed")}</Alert>
      ) : totals.isSuccess && viewer !== undefined ? (
        <PointsOverview viewer={viewer} totals={totals.data.totals} />
      ) : null}
    </PageLayout>
  );
}

function PointsOverview({
  viewer,
  totals,
}: {
  readonly viewer: RewardsViewer;
  readonly totals: readonly PointsTotal[];
}) {
  const { t } = useTranslation("rewards");
  const totalsId = useId();
  const historyId = useId();
  const managing = mayManagePoints(viewer);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const [adjusting, setAdjusting] = useState(false);
  // A Child sees their own history; a Parent the member they choose, the first one at first. A
  // member who left meanwhile drops out of the totals, so the choice falls back to the first.
  const memberId = managing
    ? (totals.find((total) => total.memberId === chosen) ?? totals[0])?.memberId
    : viewer.memberId;
  const member = totals.find((total) => total.memberId === memberId);

  return (
    <>
      <section aria-labelledby={totalsId} className="flex flex-col gap-3">
        <h2 id={totalsId} className="m-0 type-section-title text-foreground">
          {t("points.totals")}
        </h2>
        <Card padding="none">
          <ul aria-labelledby={totalsId} className="m-0 flex list-none flex-col p-0">
            {totals.map((total) => (
              <li
                key={total.memberId}
                className="flex min-h-row items-center gap-3 border-t border-solid border-border px-4 py-2.5 first:border-t-0"
              >
                <MemberAvatar memberId={total.memberId} name={total.displayName} />
                <span className="min-w-0 flex-1 type-body font-semibold wrap-anywhere">
                  {total.displayName}
                </span>
                <span className="flex-none type-body text-foreground tabular-nums">
                  {t("points.total", { points: total.points, count: total.points })}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </section>
      {memberId === undefined ? null : (
        <section aria-labelledby={historyId} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id={historyId} className="m-0 type-section-title text-foreground">
              {t("points.history")}
            </h2>
            {managing && member !== undefined ? (
              <Button
                variant="secondary"
                iconLeft={<Icon name="plus" size={14} />}
                onClick={() => {
                  setAdjusting(true);
                }}
              >
                {t("points.adjust")}
              </Button>
            ) : null}
          </div>
          {managing ? (
            <Select
              label={t("points.historyOf")}
              className="sm:max-w-80"
              value={memberId}
              options={totals.map((total) => ({
                value: total.memberId,
                label: total.displayName,
              }))}
              onChange={setChosen}
            />
          ) : null}
          {/* Keyed by the member, so another's history never shows a page of the last one's. */}
          <PointsHistory key={memberId} memberId={memberId} labelledBy={historyId} />
        </section>
      )}
      {managing && member !== undefined ? (
        <AdjustDialog
          key={member.memberId}
          member={member}
          open={adjusting}
          onClose={() => {
            setAdjusting(false);
          }}
        />
      ) : null}
    </>
  );
}

/** The member's avatar in their colour, once the members load; decoration beside their name. */
function MemberAvatar({ memberId, name }: { readonly memberId: string; readonly name: string }) {
  const members = useMembers();
  const member = members.data?.members.find((candidate) => candidate.id === memberId);
  return (
    <span aria-hidden="true" className="grid flex-none">
      <Avatar
        name={name}
        size="sm"
        {...(member === undefined ? {} : { color: member.colour })}
        {...(member?.avatarUrl == null ? {} : { src: member.avatarUrl })}
      />
    </span>
  );
}

/** A member's points entries, newest first, older ones a page at a time. */
function PointsHistory({
  memberId,
  labelledBy,
}: {
  readonly memberId: string;
  readonly labelledBy: string;
}) {
  const { t } = useTranslation("rewards");
  const history = usePointsHistory(memberId);
  if (history.isError && !history.isSuccess) {
    return <Alert tone="danger">{t("points.loadFailed")}</Alert>;
  }
  if (!history.isSuccess) return null;
  const entries = history.data.pages.flatMap((page) => page.entries);

  return (
    <div className="flex flex-col gap-4">
      {entries.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="activity" title={t("points.emptyHistory")} compact />
        </Card>
      ) : (
        <Card padding="none">
          <ul aria-labelledby={labelledBy} className="m-0 flex list-none flex-col p-0">
            {entries.map((entry) => (
              <li key={entry.id} className="border-t border-solid border-border first:border-t-0">
                <HistoryEntry entry={entry} />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {history.isFetchNextPageError ? <Alert tone="danger">{t("points.loadFailed")}</Alert> : null}
      {history.hasNextPage ? (
        <div>
          <Button
            variant="secondary"
            loading={history.isFetchingNextPage}
            onClick={() => {
              void history.fetchNextPage();
            }}
          >
            {t("points.loadMore")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One change: what made it, the points with their sign, the task or reward it was for or the
 * reason, and who made it when; one who left shows marked removed.
 */
function HistoryEntry({ entry }: { readonly entry: PointsEntry }) {
  const { t, i18n } = useTranslation("rewards");
  const nameOf = useMemberNameOf();
  const by = nameOf(entry.byMemberId);
  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(entry.createdAt));
  const added = entry.amount > 0;

  return (
    <div className="flex min-h-row items-start gap-3 px-4 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold wrap-anywhere">
          {t(`points.kinds.${entry.kind}`)}
        </span>
        {entry.taskTitle === undefined ? null : (
          <span className="type-body-sm text-muted-foreground wrap-anywhere">
            {entry.taskTitle}
          </span>
        )}
        {entry.rewardName === undefined ? null : (
          <span className="type-body-sm text-muted-foreground wrap-anywhere">
            {entry.rewardName}
          </span>
        )}
        {entry.reason === undefined ? null : (
          <span className="type-body-sm whitespace-pre-wrap text-muted-foreground wrap-anywhere">
            {entry.reason}
          </span>
        )}
        <span className="type-body-sm text-subtle-foreground">
          <time dateTime={entry.createdAt}>
            {by === undefined ? date : t("points.byAt", { name: by, date })}
          </time>
        </span>
      </span>
      <span
        className={
          added
            ? "flex-none type-body font-semibold text-success-foreground tabular-nums"
            : "flex-none type-body font-semibold text-destructive-text tabular-nums"
        }
      >
        {t("points.amount", {
          amount: entry.amount,
          count: Math.abs(entry.amount),
          formatParams: { amount: { signDisplay: "exceptZero" } },
        })}
      </span>
    </div>
  );
}

/** The amount as typed, or undefined while it isn't a whole number −1000..1000 other than 0. */
function amountOf(text: string): number | undefined {
  const trimmed = text.trim().replace("−", "-");
  if (!/^[-+]?\d{1,4}$/.test(trimmed)) return undefined;
  const amount = Number(trimmed);
  return amount !== 0 && Math.abs(amount) <= POINTS_ADJUSTMENT_MAX ? amount : undefined;
}

/** Adds points to a member's total, or takes them away, by hand with a reason: a Parent's alone. */
function AdjustDialog({
  member,
  open,
  onClose,
}: {
  readonly member: PointsTotal;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const formId = useId();
  const adjust = useAdjustPoints(member.memberId);
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const amount = amountOf(amountText);
  const reasonMissing = reason.trim() === "";
  const close = () => {
    setAmountText("");
    setReason("");
    setChecked(false);
    adjust.reset();
    onClose();
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (amount === undefined || reasonMissing || adjust.isPending) return;
    adjust.mutate(
      { amount, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.show({ tone: "success", title: t("points.adjusted") });
          close();
        },
      },
    );
  }

  return (
    <Dialog
      open={open}
      title={t("points.adjustTitle")}
      description={t("points.adjustBody", { name: member.displayName })}
      closeLabel={t("points.close")}
      onClose={close}
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t("points.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={adjust.isPending}>
            {t("points.adjustConfirm")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          type="number"
          label={t("points.adjustAmount")}
          hint={t("points.adjustAmountHint", { max: POINTS_ADJUSTMENT_MAX })}
          required
          min={-POINTS_ADJUSTMENT_MAX}
          max={POINTS_ADJUSTMENT_MAX}
          step={1}
          value={amountText}
          {...(checked && amount === undefined
            ? { error: t("points.adjustAmountInvalid", { max: POINTS_ADJUSTMENT_MAX }) }
            : {})}
          onChange={(event) => {
            setAmountText(event.target.value);
          }}
        />
        <Input
          label={t("points.adjustReason")}
          autoComplete="off"
          required
          maxLength={POINTS_REASON_MAX_LENGTH}
          value={reason}
          {...(checked && reasonMissing ? { error: t("points.adjustReasonRequired") } : {})}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
        {adjust.isError ? <Alert tone="danger">{actionErrorText(adjust.error, t)}</Alert> : null}
      </form>
    </Dialog>
  );
}
