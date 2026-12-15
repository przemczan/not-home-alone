import {
  problemTypes,
  REWARD_COST_MAX,
  REWARD_DESCRIPTION_MAX_LENGTH,
  REWARD_NAME_MAX_LENGTH,
  type ChangeReward,
  type Purchase,
  type PurchaseStatus,
  type Reward,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Icon,
  Input,
  PageHeader,
  PageLayout,
  Textarea,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useBuyReward,
  useChangeReward,
  useCreateReward,
  useDecidePurchase,
  useDeleteReward,
  usePointsTotals,
  usePurchases,
  useRewards,
  type PurchaseDecision,
} from "../../api/rewards.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { actionErrorText, useMemberNameOf } from "./rewards-parts.tsx";
import { mayManageRewards, type RewardsViewer } from "./rewards-rules.ts";
import { useRewardsViewer } from "./use-rewards-viewer.ts";

/**
 * The rewards: the active ones to buy with the member's points, and their own purchases; for a
 * Parent also the Children's purchases waiting to be handed over, and the rewards to manage.
 */
export function RewardsPage() {
  const { t } = useTranslation("rewards");
  const viewer = useRewardsViewer();
  const totals = usePointsTotals();
  // A Child's totals are their own; a Parent's everyone's, theirs among them.
  const total =
    viewer === undefined
      ? undefined
      : totals.data?.totals.find((entry) => entry.memberId === viewer.memberId)?.points;

  return (
    <PageLayout>
      <PageHeader
        title={t("rewards.title")}
        description={
          total === undefined ? undefined : t("rewards.yourTotal", { points: total, count: total })
        }
      />
      {viewer === undefined ? null : <RewardsOverview viewer={viewer} total={total} />}
    </PageLayout>
  );
}

function RewardsOverview({
  viewer,
  total,
}: {
  readonly viewer: RewardsViewer;
  readonly total: number | undefined;
}) {
  const { t } = useTranslation("rewards");
  const rewards = useRewards();
  const managing = mayManageRewards(viewer);

  return (
    <>
      {managing ? <WaitingPurchases viewer={viewer} /> : null}
      {rewards.isError ? (
        <Alert tone="danger">{t("rewards.loadFailed")}</Alert>
      ) : rewards.isSuccess ? (
        <Shop rewards={rewards.data.rewards.filter((reward) => reward.active)} total={total} />
      ) : null}
      <MyPurchases viewer={viewer} />
      {managing && rewards.isSuccess ? <ManageRewards rewards={rewards.data.rewards} /> : null}
    </>
  );
}

/**
 * The words for an error of a reward's or a purchase's action: not enough points, switched off,
 * decided already, or as any other action says it.
 */
function rewardErrorText(error: unknown, t: TFunction<"rewards">): string {
  const type = problemTypeOf(error);
  if (type === problemTypes.notEnoughPoints) return t("rewards.notEnoughPoints");
  if (type === problemTypes.rewardSwitchedOff) return t("rewards.switchedOff");
  if (type === problemTypes.purchaseAlreadyDecided) return t("rewards.alreadyDecided");
  return actionErrorText(error, t);
}

/** A section with its heading, an action beside it, and its list in a card. */
function Section({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: (labelledBy: string) => ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id={headingId} className="m-0 type-section-title text-foreground">
          {title}
        </h2>
        {action}
      </div>
      {children(headingId)}
    </section>
  );
}

/** A list of rows in a card, labelled by its section's heading. */
function RowList({
  labelledBy,
  children,
}: {
  readonly labelledBy: string;
  readonly children: ReactNode;
}) {
  return (
    <Card padding="none">
      <ul aria-labelledby={labelledBy} className="m-0 flex list-none flex-col p-0">
        {children}
      </ul>
    </Card>
  );
}

const rowClass =
  "flex min-h-row flex-wrap items-start gap-3 border-t border-solid border-border px-4 py-2.5 first:border-t-0";

/** A reward's name, description and cost. */
function RewardText({ reward, marks }: { readonly reward: Reward; readonly marks?: ReactNode }) {
  const { t } = useTranslation("rewards");
  return (
    <span className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="type-body font-semibold wrap-anywhere">{reward.name}</span>
        {marks}
      </span>
      {reward.description === "" ? null : (
        <span className="type-body-sm whitespace-pre-wrap text-muted-foreground wrap-anywhere">
          {reward.description}
        </span>
      )}
      <span className="type-body-sm text-foreground tabular-nums">
        {t("rewards.cost", { cost: reward.cost, count: reward.cost })}
      </span>
    </span>
  );
}

/** The active rewards, each with Buy, which the member's total must cover. */
function Shop({
  rewards,
  total,
}: {
  readonly rewards: readonly Reward[];
  readonly total: number | undefined;
}) {
  const { t } = useTranslation("rewards");
  const [buying, setBuying] = useState<Reward | undefined>(undefined);

  return (
    <Section title={t("rewards.shop")}>
      {(labelledBy) => (
        <>
          {rewards.length === 0 ? (
            <Card padding="none">
              <EmptyState icon="shopping-cart" title={t("rewards.emptyShop")} compact />
            </Card>
          ) : (
            <RowList labelledBy={labelledBy}>
              {rewards.map((reward) => {
                const missing = total === undefined ? undefined : reward.cost - total;
                return (
                  <li key={reward.id} className={rowClass}>
                    <RewardText reward={reward} />
                    <span className="flex flex-none flex-col items-end gap-1">
                      <Button
                        variant="secondary"
                        iconLeft={<Icon name="shopping-cart" size={14} />}
                        disabled={missing === undefined || missing > 0}
                        onClick={() => {
                          setBuying(reward);
                        }}
                      >
                        {t("rewards.buy")}
                      </Button>
                      {missing !== undefined && missing > 0 ? (
                        <span className="type-body-sm text-subtle-foreground tabular-nums">
                          {t("rewards.missing", { points: missing, count: missing })}
                        </span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </RowList>
          )}
          {/* Outside the list, so a reward switched off meanwhile leaves it with the dialog open
              to say why. */}
          {buying === undefined ? null : (
            <BuyDialog
              key={buying.id}
              reward={buying}
              onClose={() => {
                setBuying(undefined);
              }}
            />
          )}
        </>
      )}
    </Section>
  );
}

/** Asks before buying: the reward's cost comes off the member's total at once. */
function BuyDialog({ reward, onClose }: { readonly reward: Reward; readonly onClose: () => void }) {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const buy = useBuyReward(reward.id);

  return (
    <Dialog
      open
      title={t("rewards.buyTitle")}
      description={t("rewards.buyBody", {
        name: reward.name,
        cost: reward.cost,
        count: reward.cost,
      })}
      closeLabel={t("rewards.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("rewards.cancel")}
          </Button>
          <Button
            loading={buy.isPending}
            onClick={() => {
              buy.mutate(undefined, {
                onSuccess: (purchase) => {
                  toast.show({
                    tone: "success",
                    title: t("rewards.bought"),
                    description:
                      purchase.status === "waiting" ? t("rewards.boughtWaiting") : undefined,
                  });
                  onClose();
                },
              });
            }}
          >
            {t("rewards.buyConfirm")}
          </Button>
        </>
      }
    >
      {buy.isError ? <Alert tone="danger">{rewardErrorText(buy.error, t)}</Alert> : null}
    </Dialog>
  );
}

const statusTones = {
  waiting: "warning",
  given: "success",
  "turned-down": "neutral",
} as const satisfies Record<PurchaseStatus, string>;

/** A purchase's status in words: Waiting, Given or Turned down. */
function StatusBadge({ status }: { readonly status: PurchaseStatus }) {
  const { t } = useTranslation("rewards");
  return (
    <Badge tone={statusTones[status]} size="sm">
      {t(`rewards.statuses.${status}`)}
    </Badge>
  );
}

/** When a purchase was bought, as the language writes it. */
function useBoughtAt(): (purchase: Purchase) => string {
  const { i18n } = useTranslation("rewards");
  const format = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (purchase) => format.format(new Date(purchase.boughtAt));
}

/** A purchase's reward name, points, and the line below them: when, and by whom for a Parent. */
function PurchaseText({
  purchase,
  below,
  marks,
}: {
  readonly purchase: Purchase;
  readonly below: string;
  readonly marks?: ReactNode;
}) {
  const { t } = useTranslation("rewards");
  return (
    <span className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="type-body font-semibold wrap-anywhere">{purchase.rewardName}</span>
        {marks}
      </span>
      <span className="type-body-sm text-foreground tabular-nums">
        {t("rewards.cost", { cost: purchase.points, count: purchase.points })}
      </span>
      <span className="type-body-sm text-subtle-foreground">
        <time dateTime={purchase.boughtAt}>{below}</time>
      </span>
    </span>
  );
}

/** The member's own purchases, newest first, each with its status. */
function MyPurchases({ viewer }: { readonly viewer: RewardsViewer }) {
  const { t } = useTranslation("rewards");
  const purchases = usePurchases();
  const boughtAt = useBoughtAt();

  return (
    <Section title={t("rewards.myPurchases")}>
      {(labelledBy) => {
        if (purchases.isError) {
          return <Alert tone="danger">{t("rewards.purchasesLoadFailed")}</Alert>;
        }
        if (!purchases.isSuccess) return null;
        // A Parent's list holds everyone's; a Child's is their own already.
        const own = purchases.data.purchases.filter(
          (purchase) => purchase.memberId === viewer.memberId,
        );
        return own.length === 0 ? (
          <Card padding="none">
            <EmptyState icon="inbox" title={t("rewards.emptyPurchases")} compact />
          </Card>
        ) : (
          <RowList labelledBy={labelledBy}>
            {own.map((purchase) => (
              <li key={purchase.id} className={rowClass}>
                <PurchaseText
                  purchase={purchase}
                  below={t("rewards.boughtOn", { date: boughtAt(purchase) })}
                  marks={<StatusBadge status={purchase.status} />}
                />
              </li>
            ))}
          </RowList>
        );
      }}
    </Section>
  );
}

/**
 * The other members' purchases waiting for a Parent, each with Mark given and Turn down. The
 * answer is the list's, not the row's, so its toast or error stays once the row leaves.
 */
function WaitingPurchases({ viewer }: { readonly viewer: RewardsViewer }) {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const purchases = usePurchases("waiting");
  const decide = useDecidePurchase();
  const answer = (answered: PurchaseDecision) => {
    decide.mutate(answered, {
      onSuccess: () => {
        toast.show({
          tone: "success",
          title: t(
            answered.decision === "given" ? "rewards.markedGiven" : "rewards.markedTurnedDown",
          ),
        });
      },
    });
  };

  return (
    <Section title={t("rewards.waiting")}>
      {(labelledBy) => {
        if (purchases.isError) {
          return <Alert tone="danger">{t("rewards.purchasesLoadFailed")}</Alert>;
        }
        if (!purchases.isSuccess) return null;
        const waiting = purchases.data.purchases.filter(
          (purchase) => purchase.memberId !== viewer.memberId,
        );
        return (
          <>
            {waiting.length === 0 ? (
              <Card padding="none">
                <EmptyState icon="inbox" title={t("rewards.emptyWaiting")} compact />
              </Card>
            ) : (
              <RowList labelledBy={labelledBy}>
                {waiting.map((purchase) => (
                  <li key={purchase.id} className={rowClass}>
                    <WaitingPurchase
                      purchase={purchase}
                      answering={
                        decide.isPending && decide.variables.purchaseId === purchase.id
                          ? decide.variables.decision
                          : undefined
                      }
                      busy={decide.isPending}
                      onAnswer={(decision) => {
                        answer({ purchaseId: purchase.id, decision });
                      }}
                    />
                  </li>
                ))}
              </RowList>
            )}
            {decide.isError ? (
              <Alert tone="danger">{rewardErrorText(decide.error, t)}</Alert>
            ) : null}
          </>
        );
      }}
    </Section>
  );
}

/** One waiting purchase: who bought what, when, and the Parent's two answers. */
function WaitingPurchase({
  purchase,
  answering,
  busy,
  onAnswer,
}: {
  readonly purchase: Purchase;
  /** The answer being sent for this purchase, if any. */
  readonly answering: PurchaseDecision["decision"] | undefined;
  /** Whether an answer to any purchase is being sent. */
  readonly busy: boolean;
  readonly onAnswer: (decision: PurchaseDecision["decision"]) => void;
}) {
  const { t } = useTranslation("rewards");
  const nameOf = useMemberNameOf();
  const boughtAt = useBoughtAt();
  const buyer = nameOf(purchase.memberId);
  const date = boughtAt(purchase);

  return (
    <>
      <PurchaseText
        purchase={purchase}
        below={buyer === undefined ? date : t("rewards.boughtBy", { name: buyer, date })}
      />
      <span className="flex flex-none flex-wrap gap-2">
        <Button
          iconLeft={<Icon name="check" size={14} />}
          loading={answering === "given"}
          disabled={busy}
          onClick={() => {
            onAnswer("given");
          }}
        >
          {t("rewards.markGiven")}
        </Button>
        <Button
          variant="secondary"
          iconLeft={<Icon name="x" size={14} />}
          loading={answering === "turned-down"}
          disabled={busy}
          onClick={() => {
            onAnswer("turned-down");
          }}
        >
          {t("rewards.turnDown")}
        </Button>
      </span>
    </>
  );
}

/** Every reward, switched-off ones marked off, with Add, Edit, Switch off or on, and Delete. */
function ManageRewards({ rewards }: { readonly rewards: readonly Reward[] }) {
  const { t } = useTranslation("rewards");
  const [adding, setAdding] = useState(false);

  return (
    <Section
      title={t("rewards.manage")}
      action={
        <Button
          variant="secondary"
          iconLeft={<Icon name="plus" size={14} />}
          onClick={() => {
            setAdding(true);
          }}
        >
          {t("rewards.add")}
        </Button>
      }
    >
      {(labelledBy) => (
        <>
          {rewards.length === 0 ? (
            <Card padding="none">
              <EmptyState icon="shopping-cart" title={t("rewards.emptyManage")} compact />
            </Card>
          ) : (
            <RowList labelledBy={labelledBy}>
              {rewards.map((reward) => (
                <li
                  key={reward.id}
                  className="border-t border-solid border-border first:border-t-0"
                >
                  <ManagedReward reward={reward} />
                </li>
              ))}
            </RowList>
          )}
          {adding ? (
            <RewardDialog
              onClose={() => {
                setAdding(false);
              }}
            />
          ) : null}
        </>
      )}
    </Section>
  );
}

/** One reward a Parent manages, with its actions and Delete's confirmation. */
function ManagedReward({ reward }: { readonly reward: Reward }) {
  const { t } = useTranslation("rewards");
  const change = useChangeReward(reward.id);
  const remove = useDeleteReward(reward.id);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const close = () => {
    setConfirming(false);
  };

  return (
    <div className="flex flex-col gap-2 px-4 py-2.5">
      <div className="flex min-h-row flex-wrap items-start gap-3">
        <RewardText
          reward={reward}
          marks={
            reward.active ? null : (
              <Badge tone="neutral" size="sm">
                {t("rewards.off")}
              </Badge>
            )
          }
        />
        <span className="flex flex-none flex-wrap gap-2">
          <Button
            variant="secondary"
            iconLeft={<Icon name="pencil" size={14} />}
            onClick={() => {
              setEditing(true);
            }}
          >
            {t("rewards.edit")}
          </Button>
          <Button
            variant="secondary"
            iconLeft={<Icon name={reward.active ? "circle-off" : "circle-check"} size={14} />}
            loading={change.isPending}
            onClick={() => {
              change.mutate({ active: !reward.active });
            }}
          >
            {t(reward.active ? "rewards.switchOff" : "rewards.switchOn")}
          </Button>
          <Button
            variant="danger-ghost"
            iconLeft={<Icon name="trash-2" size={14} />}
            onClick={() => {
              remove.reset();
              setConfirming(true);
            }}
          >
            {t("rewards.delete")}
          </Button>
        </span>
      </div>
      {change.isError ? <Alert tone="danger">{rewardErrorText(change.error, t)}</Alert> : null}
      {editing ? (
        <RewardDialog
          reward={reward}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
      <Dialog
        open={confirming}
        tone="danger"
        title={t("rewards.deleteTitle")}
        description={t("rewards.deleteBody", { name: reward.name })}
        closeLabel={t("rewards.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("rewards.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => {
                remove.mutate(undefined, { onSuccess: close });
              }}
            >
              {t("rewards.deleteConfirm")}
            </Button>
          </>
        }
      >
        {remove.isError ? <Alert tone="danger">{rewardErrorText(remove.error, t)}</Alert> : null}
      </Dialog>
    </div>
  );
}

/** The cost as typed, or undefined while it isn't a whole number 1–10,000. */
function costOf(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return undefined;
  const cost = Number(trimmed);
  return cost >= 1 && cost <= REWARD_COST_MAX ? cost : undefined;
}

/** Makes a reward, or changes one given; a change sends only the fields that changed. */
function RewardDialog({
  reward,
  onClose,
}: {
  readonly reward?: Reward;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("rewards");
  const formId = useId();
  const toast = useToast();
  const create = useCreateReward();
  const change = useChangeReward(reward?.id ?? "");
  const save = reward === undefined ? create : change;
  const [name, setName] = useState(reward?.name ?? "");
  const [description, setDescription] = useState(reward?.description ?? "");
  const [costText, setCostText] = useState(reward === undefined ? "" : String(reward.cost));
  const [checked, setChecked] = useState(false);
  const cost = costOf(costText);
  const nameMissing = name.trim() === "";
  const saved = () => {
    toast.show({ tone: "success", title: t("rewards.saved") });
    onClose();
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (cost === undefined || nameMissing || save.isPending) return;
    const texts = { name: name.trim(), description: description.trim() };
    if (reward === undefined) {
      create.mutate(
        {
          name: texts.name,
          cost,
          ...(texts.description === "" ? {} : { description: texts.description }),
        },
        { onSuccess: saved },
      );
      return;
    }
    const changed: ChangeReward = {
      ...(texts.name === reward.name ? {} : { name: texts.name }),
      ...(texts.description === reward.description ? {} : { description: texts.description }),
      ...(cost === reward.cost ? {} : { cost }),
    };
    if (Object.keys(changed).length === 0) {
      onClose();
      return;
    }
    change.mutate(changed, { onSuccess: saved });
  }

  return (
    <Dialog
      open
      title={t(reward === undefined ? "rewards.addTitle" : "rewards.editTitle")}
      closeLabel={t("rewards.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("rewards.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={save.isPending}>
            {t(reward === undefined ? "rewards.create" : "rewards.save")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input
          label={t("rewards.name")}
          autoComplete="off"
          required
          maxLength={REWARD_NAME_MAX_LENGTH}
          value={name}
          {...(checked && nameMissing ? { error: t("rewards.nameRequired") } : {})}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
        <Textarea
          label={t("rewards.description")}
          rows={3}
          maxLength={REWARD_DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
        <Input
          type="number"
          label={t("rewards.costLabel")}
          hint={t("rewards.costHint", { max: REWARD_COST_MAX })}
          required
          min={1}
          max={REWARD_COST_MAX}
          step={1}
          value={costText}
          {...(checked && cost === undefined
            ? { error: t("rewards.costInvalid", { max: REWARD_COST_MAX }) }
            : {})}
          onChange={(event) => {
            setCostText(event.target.value);
          }}
        />
        {save.isError ? <Alert tone="danger">{rewardErrorText(save.error, t)}</Alert> : null}
      </form>
    </Dialog>
  );
}
