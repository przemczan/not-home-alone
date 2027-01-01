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
  Field,
  FormDialog,
  Icon,
  IconButton,
  Input,
  Menu,
  PageLayout,
  ProgressBar,
  Section,
  Switch,
  Textarea,
  cn,
  useToast,
  type IconName,
  type MenuItem,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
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
import { RewardEmojiField } from "./emoji-field.tsx";
import {
  actionErrorText,
  CountedTitle,
  IconTile,
  ListLoadState,
  MemberAvatar,
  PointsMark,
  RewardsHeader,
  RewardSymbol,
  useMemberNameOf,
  useOwnTotal,
} from "./rewards-parts.tsx";
import { mayManageRewards, type RewardsViewer } from "./rewards-rules.ts";
import { useRewardsViewer } from "./use-rewards-viewer.ts";

/**
 * The Rewards tab: for a Parent the Children's purchases waiting to be handed over, then the
 * rewards, switched-off ones last, to make, change and buy; for a Child the rewards to buy. Then the
 * member's own purchases: always a Child's, a Parent's once they bought one.
 */
export function RewardsPage() {
  const { t } = useTranslation("rewards");
  const viewer = useRewardsViewer();
  const managing = viewer !== undefined && mayManageRewards(viewer);
  const [adding, setAdding] = useState(false);
  const add = () => {
    setAdding(true);
  };

  return (
    <PageLayout>
      <RewardsHeader
        current="rewards"
        viewer={viewer}
        actions={
          managing ? (
            <Button iconLeft={<Icon name="plus" size={14} />} onClick={add}>
              {t("rewards.new")}
            </Button>
          ) : null
        }
      />
      {viewer === undefined ? null : (
        <>
          {managing ? <WaitingSection viewer={viewer} /> : null}
          <RewardsSection viewer={viewer} managing={managing} onAdd={add} />
          <MyPurchasesSection viewer={viewer} managing={managing} />
        </>
      )}
      {adding ? (
        <RewardDialog
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
    </PageLayout>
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

/** When a purchase was bought, as the language writes it. */
function useBoughtAt(): (purchase: Purchase) => string {
  const { i18n } = useTranslation("rewards");
  const format = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return (purchase) => format.format(new Date(purchase.boughtAt));
}

const rowClass =
  "flex min-h-row flex-wrap items-center gap-3 border-t border-solid border-border px-4 py-3 first:border-t-0";

/* ------------------------------------------------------------------------------------------------
 * Waiting to hand over
 * --------------------------------------------------------------------------------------------- */

/** A Parent's answer to a waiting purchase, while its dialog asks. */
interface Deciding {
  readonly purchase: Purchase;
  readonly decision: PurchaseDecision["decision"];
}

/**
 * The other members' purchases waiting for a Parent, each with Turn down and Mark given. Each
 * answer is asked in a dialog, as neither can be changed later; the dialog is the list's, not the
 * row's, so its error stays once the row leaves.
 */
function WaitingSection({ viewer }: { readonly viewer: RewardsViewer }) {
  const { t } = useTranslation("rewards");
  const purchases = usePurchases("waiting");
  const [deciding, setDeciding] = useState<Deciding | undefined>(undefined);
  // A Parent's own purchase is given at once; one still listed as waiting isn't theirs to answer.
  const waiting = purchases.data?.purchases.filter(
    (purchase) => purchase.memberId !== viewer.memberId,
  );

  return (
    <Section
      title={<CountedTitle title={t("rewards.waiting")} count={waiting?.length} />}
      description={t("rewards.waitingHint")}
    >
      <ListLoadState query={purchases} failed={t("rewards.purchasesLoadFailed")} />
      {waiting?.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon="inbox"
            title={t("rewards.emptyWaitingTitle")}
            description={t("rewards.emptyWaiting")}
            compact
          />
        </Card>
      ) : null}
      {waiting !== undefined && waiting.length > 0 ? (
        <Card padding="none">
          <ul aria-label={t("rewards.waiting")} className="m-0 flex list-none flex-col p-0">
            {waiting.map((purchase) => (
              <li key={purchase.id} className={rowClass}>
                <WaitingPurchase
                  purchase={purchase}
                  onDecide={(decision) => {
                    setDeciding({ purchase, decision });
                  }}
                />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {deciding === undefined ? null : (
        <DecideDialog
          key={deciding.purchase.id}
          {...deciding}
          onClose={() => {
            setDeciding(undefined);
          }}
        />
      )}
    </Section>
  );
}

/** Who bought what and when, with its points: a waiting purchase's summary. */
function WaitingSummary({ purchase }: { readonly purchase: Purchase }) {
  const { t } = useTranslation("rewards");
  const nameOf = useMemberNameOf();
  const boughtAt = useBoughtAt();
  const buyer = nameOf(purchase.memberId);
  const date = boughtAt(purchase);

  return (
    <span className="flex min-w-0 flex-1 basis-48 items-center gap-3">
      <MemberAvatar memberId={purchase.memberId} name={buyer ?? ""} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold wrap-anywhere">
          {purchase.rewardEmoji === undefined ? null : (
            <span aria-hidden="true" className="mr-1.5">
              {purchase.rewardEmoji}
            </span>
          )}
          {purchase.rewardName}
        </span>
        <span className="flex flex-wrap items-center gap-x-2 type-body-sm text-subtle-foreground">
          <time dateTime={purchase.boughtAt}>
            {buyer === undefined ? date : t("rewards.boughtBy", { name: buyer, date })}
          </time>
          <PointsMark points={purchase.points} />
        </span>
      </span>
    </span>
  );
}

/** One waiting purchase and the Parent's two answers. */
function WaitingPurchase({
  purchase,
  onDecide,
}: {
  readonly purchase: Purchase;
  readonly onDecide: (decision: PurchaseDecision["decision"]) => void;
}) {
  const { t } = useTranslation("rewards");
  return (
    <>
      <WaitingSummary purchase={purchase} />
      <span className="flex flex-none flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            onDecide("turned-down");
          }}
        >
          {t("rewards.turnDown")}
        </Button>
        <Button
          variant="secondary"
          iconLeft={<Icon name="check" size={14} />}
          onClick={() => {
            onDecide("given");
          }}
        >
          {t("rewards.markGiven")}
        </Button>
      </span>
    </>
  );
}

/**
 * Asks before marking a purchase given or turning it down, since neither can be changed later;
 * then says so in a toast. A refusal (another Parent answered first) stays in the dialog.
 */
function DecideDialog({
  purchase,
  decision,
  onClose,
}: Deciding & { readonly onClose: () => void }) {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const decide = useDecidePurchase();
  const nameOf = useMemberNameOf();
  const buyer = nameOf(purchase.memberId) ?? t("unknownMember");
  const giving = decision === "given";

  function submit() {
    // mutateAsync, so the toast still shows when the dialog was cancelled while it saved; a failure
    // shows in the dialog through `decide.error`.
    void decide.mutateAsync({ purchaseId: purchase.id, decision }).then(
      () => {
        onClose();
        return toast.show({
          tone: giving ? "success" : "neutral",
          title: giving
            ? t("toast.given", { reward: purchase.rewardName })
            : t("toast.turnedDown", {
                reward: purchase.rewardName,
                points: purchase.points,
                count: purchase.points,
                name: buyer,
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
      title={t(giving ? "rewards.giveTitle" : "rewards.turnDownTitle")}
      description={
        giving
          ? t("rewards.giveBody", { name: buyer })
          : t("rewards.turnDownBody", {
              name: buyer,
              points: purchase.points,
              count: purchase.points,
            })
      }
      primary={{
        label: t(giving ? "rewards.markGiven" : "rewards.turnDown"),
        loading: decide.isPending,
        variant: giving ? "primary" : "danger",
      }}
      cancelLabel={t("rewards.cancel")}
      closeLabel={t("rewards.close")}
      error={
        decide.isError ? <Alert tone="danger">{rewardErrorText(decide.error, t)}</Alert> : null
      }
      onSubmit={submit}
    >
      <div className="flex items-center gap-3 rounded-md border border-solid border-border bg-muted px-3 py-2.5">
        <WaitingSummary purchase={purchase} />
      </div>
    </FormDialog>
  );
}

/* ------------------------------------------------------------------------------------------------
 * Rewards
 * --------------------------------------------------------------------------------------------- */

/**
 * The rewards as cards: a Child's the ones to buy, each with Buy or how many points it still
 * needs; a Parent's every one, the switched-off ones last, each with its ⋯ menu.
 */
function RewardsSection({
  viewer,
  managing,
  onAdd,
}: {
  readonly viewer: RewardsViewer;
  readonly managing: boolean;
  readonly onAdd: () => void;
}) {
  const { t } = useTranslation("rewards");
  const rewards = useRewards();
  const totals = usePointsTotals();
  const total = useOwnTotal(viewer);
  const [buying, setBuying] = useState<Reward | undefined>(undefined);
  const all = rewards.data?.rewards;
  // The reward as it is now, so a cost changed meanwhile shows; the copy from the click once it's
  // gone, so the dialog can say why buying fails.
  const buyingNow =
    buying === undefined ? undefined : (all?.find((reward) => reward.id === buying.id) ?? buying);
  // The server lists a Child the active ones alone; one switched off meanwhile stays hidden anyway.
  const shown =
    all === undefined
      ? undefined
      : managing
        ? [...all.filter((reward) => reward.active), ...all.filter((reward) => !reward.active)]
        : all.filter((reward) => reward.active);

  return (
    <Section title={<CountedTitle title={t("rewards.list")} count={shown?.length} />}>
      <ListLoadState query={rewards} failed={t("rewards.loadFailed")} />
      {/* A Child's Buy and what a reward still needs come from their total: without it, say why. */}
      {managing || rewards.isPending ? null : (
        <ListLoadState query={totals} failed={t("points.loadFailed")} />
      )}
      {shown?.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon="gift"
            title={t(managing ? "rewards.emptyManageTitle" : "rewards.emptyShopTitle")}
            description={t(managing ? "rewards.emptyManage" : "rewards.emptyShop")}
            action={
              managing ? (
                <Button iconLeft={<Icon name="plus" size={14} />} onClick={onAdd}>
                  {t("rewards.new")}
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : null}
      {shown !== undefined && shown.length > 0 ? (
        <ul
          aria-label={t("rewards.list")}
          className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 md:gap-3 lg:grid-cols-3"
        >
          {shown.map((reward) => (
            <li key={reward.id} className="flex min-w-0">
              <RewardCard
                reward={reward}
                managing={managing}
                total={total}
                onBuy={() => {
                  setBuying(reward);
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {/* Outside the list, so a reward switched off meanwhile leaves it with the dialog open to
          say why. */}
      {buyingNow === undefined || total === undefined ? null : (
        <BuyDialog
          key={buyingNow.id}
          reward={buyingNow}
          total={total}
          onClose={() => {
            setBuying(undefined);
          }}
        />
      )}
    </Section>
  );
}

/** One reward as a card: its name, description and cost, then what the member can do with it. */
function RewardCard({
  reward,
  managing,
  total,
  onBuy,
}: {
  readonly reward: Reward;
  readonly managing: boolean;
  readonly total: number | undefined;
  readonly onBuy: () => void;
}) {
  const { t } = useTranslation("rewards");
  const affordable = total !== undefined && total >= reward.cost;

  return (
    <article
      className={cn(
        "relative flex min-w-0 flex-1 flex-col gap-3 rounded-lg border border-border p-4",
        // Switched off: an outline only, so it reads as set aside.
        reward.active ? "border-solid bg-card shadow-xs" : "border-dashed bg-transparent",
      )}
    >
      <div className={cn("flex min-w-0 items-start gap-3", managing && "pr-10")}>
        <IconTile tone={reward.active ? "brand" : "neutral"}>
          <RewardSymbol emoji={reward.emoji} />
        </IconTile>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3
            className={cn(
              "m-0 type-card-title wrap-anywhere",
              reward.active ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {reward.name}
          </h3>
          {reward.description === "" ? null : (
            <p className="m-0 type-body-sm whitespace-pre-wrap text-muted-foreground wrap-anywhere">
              {reward.description}
            </p>
          )}
        </div>
      </div>
      <div className="mt-auto flex min-h-control-md flex-wrap items-center gap-3 border-t border-solid border-border pt-3">
        <PointsMark points={reward.cost} large muted={!reward.active} />
        <span className="flex-1" />
        {managing && !reward.active ? (
          <Badge tone="neutral" size="sm" icon={<Icon name="power" size={14} />}>
            {t("rewards.off")}
          </Badge>
        ) : null}
        {managing ? null : affordable ? (
          <Button
            variant="secondary"
            iconLeft={<Icon name="shopping-cart" size={14} />}
            onClick={onBuy}
          >
            {t("rewards.buy")}
          </Button>
        ) : total === undefined ? null : (
          <Missing points={reward.cost - total} cost={reward.cost} />
        )}
      </div>
      {managing ? <RewardMenu reward={reward} affordable={affordable} onBuy={onBuy} /> : null}
    </article>
  );
}

/** How many points a reward still needs, with a bar of how far along the member is. */
function Missing({ points, cost }: { readonly points: number; readonly cost: number }) {
  const { t } = useTranslation("rewards");
  return (
    <span className="flex min-w-0 flex-col items-end gap-1 type-body-sm text-muted-foreground tabular-nums">
      {t("rewards.missing", { points, count: points })}
      {/* The words say how far along it is; the bar only shows it. */}
      <span aria-hidden="true" className="w-24">
        <ProgressBar size="sm" tone="warning" value={cost - points} max={cost} />
      </span>
    </span>
  );
}

/**
 * A Parent's ⋯ menu of a reward: Buy when their points cover it, Edit, Switch off or on, Delete.
 * Switching happens at once and toasts with Undo; Delete asks first, as it can't be undone.
 */
function RewardMenu({
  reward,
  affordable,
  onBuy,
}: {
  readonly reward: Reward;
  readonly affordable: boolean;
  readonly onBuy: () => void;
}) {
  const { t } = useTranslation("rewards");
  const switching = useSwitchWithUndo(reward);
  const [open, setOpen] = useState<"edit" | "delete" | undefined>(undefined);
  const close = () => {
    setOpen(undefined);
  };
  const items: MenuItem[] = [
    ...(reward.active && affordable
      ? [
          {
            label: t("rewards.buy"),
            icon: <Icon name="shopping-cart" size={16} />,
            onSelect: onBuy,
          },
        ]
      : []),
    {
      label: t("rewards.edit"),
      icon: <Icon name="pencil" size={16} />,
      onSelect: () => {
        setOpen("edit");
      },
    },
    {
      label: t(reward.active ? "rewards.switchOff" : "rewards.switchOn"),
      icon: <Icon name="power" size={16} />,
      disabled: switching.isPending,
      onSelect: switching.toggle,
    },
    { divider: true },
    {
      label: t("rewards.delete"),
      icon: <Icon name="trash-2" size={16} />,
      danger: true,
      onSelect: () => {
        setOpen("delete");
      },
    },
  ];

  return (
    <>
      <Menu
        align="end"
        width={200}
        items={items}
        className="absolute top-2 right-2"
        trigger={
          <IconButton
            label={t("rewards.more", { name: reward.name })}
            variant="ghost"
            icon={<Icon name="more-horizontal" size={16} />}
          />
        }
      />
      {open === "edit" ? <RewardDialog reward={reward} onClose={close} /> : null}
      {open === "delete" ? <DeleteRewardDialog reward={reward} onClose={close} /> : null}
    </>
  );
}

/**
 * Switches a reward off, or on again, at once, then says so in a toast; switching off can be
 * undone from it (there for 8 seconds), as nobody could buy the reward meanwhile.
 */
function useSwitchWithUndo(reward: Reward): {
  readonly toggle: () => void;
  readonly isPending: boolean;
} {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const change = useChangeReward(reward.id);

  function showError(error: unknown) {
    toast.show({ tone: "danger", title: rewardErrorText(error, t) });
  }

  function showDone(active: boolean) {
    if (active) {
      toast.show({ title: t("toast.switchedOn", { reward: reward.name }) });
      return;
    }
    const id = toast.show({
      title: t("toast.switchedOff", { reward: reward.name }),
      action: (
        <Button
          variant="secondary"
          onClick={() => {
            toast.dismiss(id);
            void change.mutateAsync({ active: true }).catch(showError);
          }}
        >
          {t("toast.undo")}
        </Button>
      ),
    });
  }

  function toggle() {
    const active = !reward.active;
    // mutateAsync, not mutate's callbacks: an unmounted mutate calls nothing, and the reward's card
    // may go meanwhile (deleted by another Parent).
    void change.mutateAsync({ active }).then(() => showDone(active), showError);
  }

  return { toggle, isPending: change.isPending };
}

/** Asks before buying: the reward's cost comes off the member's total at once. */
function BuyDialog({
  reward,
  total,
  onClose,
}: {
  readonly reward: Reward;
  readonly total: number;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const buy = useBuyReward(reward.id);

  return (
    <Dialog
      open
      title={t("rewards.buyTitle", { name: reward.name })}
      description={t("rewards.buyBody", {
        cost: reward.cost,
        count: reward.cost,
        left: Math.max(0, total - reward.cost),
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
              // mutateAsync, so the toast still shows when the dialog was closed while it saved;
              // the dialog shows a failure.
              void buy.mutateAsync().then(
                (purchase) => {
                  onClose();
                  return toast.show({
                    tone: "success",
                    // A Child's purchase waits for a Parent; a Parent's is given at once.
                    title: t(purchase.status === "waiting" ? "toast.bought" : "toast.boughtGiven", {
                      reward: reward.name,
                    }),
                  });
                },
                () => undefined,
              );
            }}
          >
            {t("rewards.buyConfirm", { count: reward.cost })}
          </Button>
        </>
      }
    >
      {buy.isError ? <Alert tone="danger">{rewardErrorText(buy.error, t)}</Alert> : null}
    </Dialog>
  );
}

/** Asks before deleting a reward, since deleting is final, and deletes it once confirmed. */
function DeleteRewardDialog({
  reward,
  onClose,
}: {
  readonly reward: Reward;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const remove = useDeleteReward(reward.id);

  return (
    <Dialog
      open
      tone="danger"
      title={t("rewards.deleteTitle", { name: reward.name })}
      description={t("rewards.deleteBody")}
      closeLabel={t("rewards.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("rewards.cancel")}
          </Button>
          <Button
            variant="danger"
            iconLeft={<Icon name="trash-2" size={14} />}
            loading={remove.isPending}
            onClick={() => {
              // Not mutate's onSuccess: the refetch takes the card, and this dialog with it, away
              // before the answer is read, and an unmounted mutate calls nothing.
              void remove.mutateAsync().then(
                () => {
                  onClose();
                  return toast.show({ title: t("toast.deleted", { reward: reward.name }) });
                },
                // The dialog shows the failure.
                () => undefined,
              );
            }}
          >
            {t("rewards.deleteConfirm")}
          </Button>
        </>
      }
    >
      {remove.isError ? <Alert tone="danger">{rewardErrorText(remove.error, t)}</Alert> : null}
    </Dialog>
  );
}

/** The cost as typed, or undefined while it isn't a whole number 1–10,000. */
function costOf(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return undefined;
  const cost = Number(trimmed);
  return cost >= 1 && cost <= REWARD_COST_MAX ? cost : undefined;
}

/**
 * Makes a reward, or changes one given, whether it can be bought first; a change sends only the
 * fields that changed. Rendered only while open, so each opening starts from the reward as it is.
 */
function RewardDialog({
  reward,
  onClose,
}: {
  readonly reward?: Reward;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("rewards");
  const toast = useToast();
  const create = useCreateReward();
  const change = useChangeReward(reward?.id ?? "");
  const save = reward === undefined ? create : change;
  const [active, setActive] = useState(reward?.active ?? true);
  const [name, setName] = useState(reward?.name ?? "");
  const [description, setDescription] = useState(reward?.description ?? "");
  const [costText, setCostText] = useState(reward === undefined ? "" : String(reward.cost));
  const [emoji, setEmoji] = useState(reward?.emoji ?? "");
  const [checked, setChecked] = useState(false);
  const cost = costOf(costText);
  const nameMissing = name.trim() === "";
  const costError =
    checked && cost === undefined ? t("rewards.costInvalid", { max: REWARD_COST_MAX }) : undefined;

  function submit() {
    setChecked(true);
    if (cost === undefined || nameMissing) return;
    const texts = { name: name.trim(), description: description.trim() };
    // mutateAsync, so the toast still shows when the dialog was cancelled while it saved; a failure
    // shows in the dialog through `save.error`.
    if (reward === undefined) {
      void create
        .mutateAsync({
          name: texts.name,
          cost,
          ...(texts.description === "" ? {} : { description: texts.description }),
          ...(emoji === "" ? {} : { emoji }),
        })
        .then(
          () => {
            onClose();
            return toast.show({ tone: "success", title: t("toast.added", { reward: texts.name }) });
          },
          () => undefined,
        );
      return;
    }
    const changed: ChangeReward = {
      ...(texts.name === reward.name ? {} : { name: texts.name }),
      ...(texts.description === reward.description ? {} : { description: texts.description }),
      ...(cost === reward.cost ? {} : { cost }),
      ...(emoji === (reward.emoji ?? "") ? {} : { emoji }),
      ...(active === reward.active ? {} : { active }),
    };
    if (Object.keys(changed).length === 0) {
      onClose();
      return;
    }
    void change.mutateAsync(changed).then(
      () => {
        onClose();
        return toast.show({ tone: "success", title: t("toast.saved") });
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
      title={t(reward === undefined ? "rewards.addTitle" : "rewards.editTitle")}
      primary={{
        label: t(reward === undefined ? "rewards.create" : "rewards.save"),
        loading: save.isPending,
      }}
      cancelLabel={t("rewards.cancel")}
      closeLabel={t("rewards.close")}
      error={save.isError ? <Alert tone="danger">{rewardErrorText(save.error, t)}</Alert> : null}
      onSubmit={submit}
    >
      {reward === undefined ? null : (
        <Switch
          label={t("rewards.available")}
          description={t("rewards.availableHint")}
          checked={active}
          onChange={setActive}
        />
      )}
      <Input
        label={t("rewards.name")}
        autoComplete="off"
        maxLength={REWARD_NAME_MAX_LENGTH}
        value={name}
        error={checked && nameMissing ? t("rewards.nameRequired") : undefined}
        onChange={(event) => {
          setName(event.target.value);
        }}
      />
      <Field label={t("rewards.description")} optional={t("rewards.optional")}>
        <Textarea
          rows={2}
          maxLength={REWARD_DESCRIPTION_MAX_LENGTH}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
          }}
        />
      </Field>
      <Field
        label={t("rewards.costLabel")}
        hint={t("rewards.costHint", { max: REWARD_COST_MAX })}
        error={costError}
      >
        <span className="flex items-center gap-2">
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={REWARD_COST_MAX}
            step={1}
            className="w-field-xs"
            value={costText}
            onChange={(event) => {
              setCostText(event.target.value);
            }}
          />
          <span className="type-body text-muted-foreground">{t("rewards.costUnit")}</span>
        </span>
      </Field>
      <RewardEmojiField value={emoji} onChange={setEmoji} />
    </FormDialog>
  );
}

/* ------------------------------------------------------------------------------------------------
 * My purchases
 * --------------------------------------------------------------------------------------------- */

const statusLooks = {
  waiting: { tone: "info", icon: "hourglass" },
  given: { tone: "success", icon: "check" },
  "turned-down": { tone: "neutral", icon: "x" },
} as const satisfies Record<
  PurchaseStatus,
  { readonly tone: "info" | "success" | "neutral"; readonly icon: IconName }
>;

/** A purchase's status in words, with its icon: Waiting, Given or Turned down. */
function StatusBadge({ status }: { readonly status: PurchaseStatus }) {
  const { t } = useTranslation("rewards");
  const look = statusLooks[status];
  return (
    <Badge tone={look.tone} size="sm" icon={<Icon name={look.icon} size={14} />}>
      {t(`rewards.statuses.${status}`)}
    </Badge>
  );
}

/**
 * The member's own purchases, newest first, each with its status. A Child's always shows; a
 * Parent's only once they bought one, as a Parent mostly hands rewards over rather than buys them.
 */
function MyPurchasesSection({
  viewer,
  managing,
}: {
  readonly viewer: RewardsViewer;
  readonly managing: boolean;
}) {
  const { t } = useTranslation("rewards");
  const purchases = usePurchases();
  // A Parent's list holds everyone's; a Child's is their own already.
  const own = purchases.data?.purchases.filter((purchase) => purchase.memberId === viewer.memberId);
  if (managing && (own === undefined || own.length === 0)) return null;

  return (
    <Section title={<CountedTitle title={t("rewards.myPurchases")} count={own?.length} />}>
      <ListLoadState query={purchases} failed={t("rewards.purchasesLoadFailed")} />
      {own?.length === 0 ? (
        <Card padding="none">
          <EmptyState
            icon="shopping-cart"
            title={t("rewards.emptyPurchasesTitle")}
            description={t("rewards.emptyPurchases")}
            compact
          />
        </Card>
      ) : null}
      {own !== undefined && own.length > 0 ? (
        <Card padding="none">
          <ul aria-label={t("rewards.myPurchases")} className="m-0 flex list-none flex-col p-0">
            {own.map((purchase) => (
              <li key={purchase.id} className={rowClass}>
                <OwnPurchase purchase={purchase} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </Section>
  );
}

/** One of the member's purchases: the reward, when it was bought for how much, and its status. */
function OwnPurchase({ purchase }: { readonly purchase: Purchase }) {
  const { t } = useTranslation("rewards");
  const boughtAt = useBoughtAt();
  const line = {
    date: boughtAt(purchase),
    points: purchase.points,
    count: purchase.points,
  };

  return (
    <>
      <IconTile>
        <RewardSymbol emoji={purchase.rewardEmoji} />
      </IconTile>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold wrap-anywhere">{purchase.rewardName}</span>
        <time dateTime={purchase.boughtAt} className="type-body-sm text-subtle-foreground">
          {purchase.status === "turned-down"
            ? t("rewards.purchaseRefundedLine", line)
            : t("rewards.purchaseLine", line)}
        </time>
      </span>
      <StatusBadge status={purchase.status} />
    </>
  );
}
