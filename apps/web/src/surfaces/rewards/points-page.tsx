import {
  POINTS_ADJUSTMENT_MAX,
  POINTS_REASON_MAX_LENGTH,
  type PointsEntry,
  type PointsEntryKind,
  type PointsTotal,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  FieldRow,
  FormDialog,
  Icon,
  Input,
  PageLayout,
  Section,
  SegmentedControl,
  Select,
  cn,
  useToast,
  type IconName,
} from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAdjustPoints, usePointsHistory, usePointsTotals } from "../../api/rewards.ts";
import {
  actionErrorText,
  IconTile,
  ListLoadState,
  type IconTileTone,
  MemberAvatar,
  RewardsHeader,
  useMemberNameOf,
} from "./rewards-parts.tsx";
import { mayManagePoints } from "./rewards-rules.ts";
import { useRewardsViewer } from "./use-rewards-viewer.ts";

/**
 * The Points tab: a Child's own history, their total in the header; a Parent's every member's
 * totals as tiles that pick whose history shows, and changes by hand.
 */
export function PointsPage() {
  const { t } = useTranslation("rewards");
  const viewer = useRewardsViewer();
  const managing = viewer !== undefined && mayManagePoints(viewer);
  const totals = usePointsTotals();
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const [adjusting, setAdjusting] = useState(false);
  const everyone = totals.data?.totals;
  // A Parent sees the member they choose, the first one at first. A member who left meanwhile
  // drops out of the totals, so the choice falls back to the first.
  const member = everyone?.find((total) => total.memberId === chosen) ?? everyone?.[0];

  return (
    <PageLayout>
      <RewardsHeader
        current="points"
        viewer={viewer}
        actions={
          managing && member !== undefined ? (
            <Button
              iconLeft={<Icon name="plus" size={14} />}
              // Its icon alone on a phone, so the title keeps its room; its name stays its label.
              className="max-md:w-control-md max-md:gap-0 max-md:px-0"
              onClick={() => {
                setAdjusting(true);
              }}
            >
              <span className="max-md:sr-only">{t("points.adjust")}</span>
            </Button>
          ) : null
        }
      />
      {viewer === undefined ? null : managing ? (
        <>
          <Section title={t("points.totals")}>
            <ListLoadState query={totals} failed={t("points.loadFailed")} />
            {everyone === undefined || member === undefined ? null : (
              <TotalTiles totals={everyone} chosen={member.memberId} onChoose={setChosen} />
            )}
          </Section>
          {member === undefined ? null : (
            <HistorySection memberId={member.memberId} name={member.displayName} />
          )}
        </>
      ) : (
        <HistorySection memberId={viewer.memberId} />
      )}
      {adjusting && everyone !== undefined && member !== undefined ? (
        <AdjustDialog
          totals={everyone}
          memberId={member.memberId}
          onClose={() => {
            setAdjusting(false);
          }}
        />
      ) : null}
    </PageLayout>
  );
}

/** Every member's total as a tile; the tile pressed is whose history shows. */
function TotalTiles({
  totals,
  chosen,
  onChoose,
}: {
  readonly totals: readonly PointsTotal[];
  readonly chosen: string;
  readonly onChoose: (memberId: string) => void;
}) {
  const { t } = useTranslation("rewards");
  return (
    <ul
      aria-label={t("points.whose")}
      className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3 md:gap-3 lg:grid-cols-4"
    >
      {totals.map((total) => {
        const pressed = total.memberId === chosen;
        return (
          <li key={total.memberId} className="flex min-w-0">
            <button
              type="button"
              aria-pressed={pressed}
              onClick={() => {
                onChoose(total.memberId);
              }}
              className={cn(
                "flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg border border-solid bg-card p-3 text-left shadow-xs transition-colors duration-fast ease-out md:gap-3 md:px-4 md:py-3.5",
                pressed
                  ? "border-brand ring-1 ring-brand ring-inset"
                  : "border-border hover:border-border-strong",
              )}
            >
              <MemberAvatar memberId={total.memberId} name={total.displayName} size="lg" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate type-label text-muted-foreground">
                  {total.displayName}
                </span>
                <span className="flex items-baseline gap-1.5 text-foreground">
                  <span aria-hidden="true" className="type-metric-sm">
                    {total.points.toLocaleString()}
                  </span>
                  <span aria-hidden="true" className="type-body-sm text-subtle-foreground">
                    {t("points.unit", { count: total.points })}
                  </span>
                  <span className="sr-only">
                    {t("points.total", { points: total.points, count: total.points })}
                  </span>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A member's points entries, newest first, older ones a page at a time. Keyed by the member, so
 * another's history never shows a page of the last one's.
 */
function HistorySection({
  memberId,
  name,
}: {
  readonly memberId: string;
  /** Whose history it is, said under the title for a Parent, who picks it. */
  readonly name?: string;
}) {
  const { t } = useTranslation("rewards");
  return (
    <Section
      title={t("points.history")}
      description={name === undefined ? undefined : t("points.historyOf", { name })}
    >
      <PointsHistory key={memberId} memberId={memberId} />
    </Section>
  );
}

function PointsHistory({ memberId }: { readonly memberId: string }) {
  const { t } = useTranslation("rewards");
  const history = usePointsHistory(memberId);
  const entries = history.data?.pages.flatMap((page) => page.entries);

  return (
    <>
      <ListLoadState query={history} failed={t("points.loadFailed")} />
      {entries?.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon="star"
            title={t("points.emptyHistoryTitle")}
            description={t("points.emptyHistory")}
            compact
          />
        </Card>
      ) : null}
      {entries !== undefined && entries.length > 0 ? (
        <Card padding="none">
          <ul aria-label={t("points.history")} className="m-0 flex list-none flex-col p-0">
            {entries.map((entry) => (
              <li key={entry.id} className="border-t border-solid border-border first:border-t-0">
                <HistoryEntry entry={entry} />
              </li>
            ))}
          </ul>
          {history.hasNextPage ? (
            <div className="flex justify-center border-t border-solid border-border p-2">
              <Button
                variant="ghost"
                loading={history.isFetchingNextPage}
                onClick={() => {
                  void history.fetchNextPage();
                }}
              >
                {t("points.loadMore")}
              </Button>
            </div>
          ) : null}
        </Card>
      ) : null}
      {history.isFetchNextPageError ? <Alert tone="danger">{t("points.loadFailed")}</Alert> : null}
    </>
  );
}

const kindIcons = {
  "task-approved": "check",
  "approval-undone": "undo-2",
  "by-hand": "pencil",
  "reward-bought": "shopping-cart",
  "reward-refunded": "undo-2",
} as const satisfies Record<PointsEntryKind, IconName>;

const kindTones = {
  "task-approved": "success",
  "approval-undone": "warning",
  "by-hand": "neutral",
  "reward-bought": "brand",
  "reward-refunded": "info",
} as const satisfies Record<PointsEntryKind, IconTileTone>;

/**
 * One change: the task, reward or reason it was for, what made it, who made it when (one who left
 * shows marked removed), and the points with their sign.
 */
function HistoryEntry({ entry }: { readonly entry: PointsEntry }) {
  const { t, i18n } = useTranslation("rewards");
  const nameOf = useMemberNameOf();
  const by = nameOf(entry.byMemberId);
  const date = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(entry.createdAt));
  const kind = t(`points.kinds.${entry.kind}`);
  const what = entry.taskTitle ?? entry.rewardName ?? entry.reason;
  const when = by === undefined ? date : t("points.byAt", { name: by, date });
  const added = entry.amount > 0;

  return (
    <div className="flex min-h-row items-center gap-3 px-4 py-3">
      <IconTile tone={kindTones[entry.kind]}>
        <Icon name={kindIcons[entry.kind]} size={20} />
      </IconTile>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold whitespace-pre-wrap wrap-anywhere">
          {what ?? kind}
        </span>
        <span className="type-body-sm text-subtle-foreground">
          <time dateTime={entry.createdAt}>
            {what === undefined ? when : t("points.entryLine", { kind, when })}
          </time>
        </span>
      </span>
      <span
        className={cn(
          "flex-none type-body font-semibold tabular-nums",
          added ? "text-success-foreground" : "text-destructive-text",
        )}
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

/** Whether the change adds points or takes them away. */
type Direction = "add" | "take";

/** The amount as typed, or undefined while it isn't a whole number 1–1,000. */
function amountOf(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/.test(trimmed)) return undefined;
  const amount = Number(trimmed);
  return amount >= 1 && amount <= POINTS_ADJUSTMENT_MAX ? amount : undefined;
}

/**
 * Adds points to a member's total, or takes them away, by hand with a reason: a Parent's alone.
 * It starts on the member whose history shows. Rendered only while open, so it starts empty.
 */
function AdjustDialog({
  totals,
  memberId: firstMemberId,
  onClose,
}: {
  readonly totals: readonly PointsTotal[];
  readonly memberId: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const changeId = useId();
  const amountMessageId = useId();
  const [memberId, setMemberId] = useState(firstMemberId);
  const [direction, setDirection] = useState<Direction>("add");
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const adjust = useAdjustPoints(memberId);
  const amount = amountOf(amountText);
  const reasonMissing = reason.trim() === "";
  const amountInvalid = checked && amount === undefined;
  const adding = direction === "add";
  const name = totals.find((total) => total.memberId === memberId)?.displayName ?? "";

  function submit() {
    setChecked(true);
    if (amount === undefined || reasonMissing) return;
    // mutateAsync, so the toast still shows when the dialog was cancelled while it saved; a failure
    // shows in the dialog through `adjust.error`.
    void adjust.mutateAsync({ amount: adding ? amount : -amount, reason: reason.trim() }).then(
      () => {
        onClose();
        return toast.show({
          tone: "success",
          title: t(adding ? "points.toast.added" : "points.toast.taken", {
            amount,
            count: amount,
            name,
          }),
        });
      },
      () => undefined,
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("points.adjustTitle")}
      primary={{
        label:
          amount === undefined
            ? t(adding ? "points.addPoints" : "points.takeAwayPoints")
            : t(adding ? "points.addConfirm" : "points.takeAwayConfirm", { count: amount }),
        loading: adjust.isPending,
      }}
      cancelLabel={t("points.cancel")}
      closeLabel={t("points.close")}
      error={
        adjust.isError ? <Alert tone="danger">{actionErrorText(adjust.error, t)}</Alert> : null
      }
      onSubmit={submit}
    >
      <Field label={t("points.for")} width="md">
        <Select
          value={memberId}
          options={totals.map((total) => ({ value: total.memberId, label: total.displayName }))}
          onChange={(value) => {
            setMemberId(value);
            adjust.reset();
          }}
        />
      </Field>
      {/* One hint, or one error, under the row, for the change and its points together. */}
      <div className="flex flex-col gap-1.5">
        <FieldRow>
          <div className="flex flex-col gap-1.5">
            <span id={changeId} className="type-label text-foreground">
              {t("points.change")}
            </span>
            <SegmentedControl
              aria-labelledby={changeId}
              value={direction}
              options={[
                { value: "add", label: t("points.add"), icon: <Icon name="plus" size={14} /> },
                {
                  value: "take",
                  label: t("points.takeAway"),
                  icon: <Icon name="minus" size={14} />,
                },
              ]}
              onChange={(value) => {
                setDirection(value === "take" ? "take" : "add");
              }}
            />
          </div>
          <Field label={t("points.adjustAmount")} width="xs">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={POINTS_ADJUSTMENT_MAX}
              step={1}
              value={amountText}
              aria-describedby={amountMessageId}
              aria-invalid={amountInvalid ? true : undefined}
              onChange={(event) => {
                setAmountText(event.target.value);
              }}
            />
          </Field>
        </FieldRow>
        <p
          id={amountMessageId}
          className={cn(
            "m-0 type-caption",
            amountInvalid ? "text-destructive-text" : "text-subtle-foreground",
          )}
        >
          {t(amountInvalid ? "points.adjustAmountInvalid" : "points.adjustAmountHint", {
            max: POINTS_ADJUSTMENT_MAX,
          })}
        </p>
      </div>
      <Input
        label={t("points.adjustReason")}
        autoComplete="off"
        maxLength={POINTS_REASON_MAX_LENGTH}
        value={reason}
        hint={t("points.reasonHint")}
        error={checked && reasonMissing ? t("points.adjustReasonRequired") : undefined}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
    </FormDialog>
  );
}
