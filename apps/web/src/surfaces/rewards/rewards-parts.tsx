import { problemTypes, shownMemberColour } from "@nothomealone/contracts";
import {
  Avatar,
  Card,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  Tabs,
  cn,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { usePointsTotals } from "../../api/rewards.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { memberName } from "../../shell/member-name.ts";
import { pointsPath, rewardsPath } from "../../shell/rewards-paths.ts";
import type { RewardsViewer } from "./rewards-rules.ts";

/**
 * The words for an error of an action on points or rewards: only a Parent may, a reason the common
 * words name, or "didn't work".
 */
export function actionErrorText(error: unknown, t: TFunction<"rewards">): string {
  if (problemTypeOf(error) === problemTypes.forbidden) return t("errors.forbidden");
  const key = commonErrorKey(error);
  return key === "errors.generic" ? t("errors.failed") : t(key, { ns: "common" });
}

/** The name a member who did something shows under, once the members load. */
export function useMemberNameOf(): (memberId: string) => string | undefined {
  const { t } = useTranslation("rewards");
  const members = useMembers();
  return (memberId) => {
    // A name not found before the members load isn't one who left.
    if (!members.isSuccess) return undefined;
    const member = members.data.members.find((candidate) => candidate.id === memberId);
    return member === undefined ? t("unknownMember") : memberName(member, t);
  };
}

/** The member's own points total, once the totals load: a Parent's is among everyone's. */
export function useOwnTotal(viewer: RewardsViewer | undefined): number | undefined {
  const totals = usePointsTotals();
  if (viewer === undefined) return undefined;
  return totals.data?.totals.find((entry) => entry.memberId === viewer.memberId)?.points;
}

/** Which of the module's two screens is shown. */
export type RewardsTab = "rewards" | "points";

/**
 * The one header of both screens: the title "Rewards", the screen's own actions, the member's
 * total for a Child or anyone with points, and the Rewards / Points tabs. Its title, total and tabs
 * are the same on both screens, so switching tabs moves nothing.
 */
export function RewardsHeader({
  current,
  viewer,
  actions,
}: {
  readonly current: RewardsTab;
  readonly viewer: RewardsViewer | undefined;
  readonly actions?: ReactNode;
}) {
  const { t } = useTranslation("rewards");
  const total = useOwnTotal(viewer);
  // A Parent who never had points has nothing to spend, so "You have 0 points" says nothing.
  const showsTotal = total !== undefined && (viewer?.role === "child" || total > 0);

  return (
    <PageHeader
      title={t("rewards.title")}
      actions={actions}
      details={
        showsTotal ? (
          <p className="m-0 flex items-center gap-1.5 type-body text-muted-foreground tabular-nums">
            <Icon name="star" size={16} className="text-warning-foreground" />
            {t("rewards.yourTotal", { points: total, count: total })}
          </p>
        ) : undefined
      }
    >
      <Tabs
        aria-label={t("rewards.title")}
        moreLabel={t("tabs.more", { ns: "common" })}
        value={current}
        tabs={[
          {
            value: "rewards",
            href: rewardsPath,
            icon: <Icon name="gift" size={16} />,
            label: t("tabs.rewards"),
          },
          {
            value: "points",
            href: pointsPath,
            icon: <Icon name="star" size={16} />,
            label: t("tabs.points"),
          },
        ]}
        renderLink={({ href, children, ...rest }) => (
          <Link to={href} activeOptions={{ exact: true }} {...rest}>
            {children}
          </Link>
        )}
      />
    </PageHeader>
  );
}

/**
 * A number of points in a pill with its star: the number for the eye, the unit for a screen reader,
 * so a card's cost reads "40 points" though it shows "★ 40". `muted` greys it, for a reward
 * switched off.
 */
export function PointsMark({
  points,
  large = false,
  muted = false,
  className,
}: {
  readonly points: number;
  readonly large?: boolean;
  readonly muted?: boolean;
  readonly className?: string;
}) {
  const { t } = useTranslation("rewards");
  return (
    <span
      className={cn(
        "inline-flex flex-none items-center gap-1 rounded-full font-semibold whitespace-nowrap tabular-nums",
        large ? "h-7.5 pr-3 pl-2.25 type-body" : "h-6.5 pr-2.25 pl-1.75 type-body-sm",
        muted ? "bg-secondary text-muted-foreground" : "bg-warning-subtle text-warning-foreground",
        className,
      )}
    >
      <Icon
        name="star"
        size={large ? 16 : 14}
        color={muted ? "var(--nha-subtle-foreground)" : "var(--nha-warning)"}
        className={muted ? "fill-subtle-foreground" : "fill-warning"}
      />
      <span aria-hidden="true">{points.toLocaleString()}</span>
      <span className="sr-only">{t("rewards.cost", { cost: points, count: points })}</span>
    </span>
  );
}

/** The member's avatar in their colour, once the members load; decoration beside their name. */
export function MemberAvatar({
  memberId,
  name,
  size = "sm",
}: {
  readonly memberId: string;
  readonly name: string;
  readonly size?: "sm" | "md" | "lg";
}) {
  const members = useMembers();
  const member = members.data?.members.find((candidate) => candidate.id === memberId);
  return (
    <span aria-hidden="true" className="grid flex-none">
      <Avatar
        name={name}
        size={size}
        {...(member === undefined ? {} : { color: shownMemberColour(member) })}
        {...(member?.avatarUrl == null ? {} : { src: member.avatarUrl })}
      />
    </span>
  );
}

/** The colour of an IconTile, which tells kinds apart at a glance. */
export type IconTileTone = "neutral" | "brand" | "success" | "info" | "warning";

const iconTileTones: Record<IconTileTone, string> = {
  neutral: "bg-secondary text-muted-foreground",
  brand: "bg-brand-subtle text-brand-subtle-foreground",
  success: "bg-success-subtle text-success-foreground",
  info: "bg-info-subtle text-info-foreground",
  warning: "bg-warning-subtle text-warning-foreground",
};

/** An icon in a small tile, which leads a reward's card or a row of a list. */
export function IconTile({
  tone = "neutral",
  children,
}: {
  readonly tone?: IconTileTone;
  readonly children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-10 flex-none place-items-center rounded-md", iconTileTones[tone])}
    >
      {children}
    </span>
  );
}

/** What leads a reward or a purchase of one: its emoji, or the gift icon without one. */
export function RewardSymbol({ emoji }: { readonly emoji: string | undefined }) {
  if (emoji === undefined) return <Icon name="gift" size={20} />;
  return (
    <span aria-hidden="true" className="type-section-title">
      {emoji}
    </span>
  );
}

/** A section's title with how many it holds, which is for the eye: the list says it too. */
export function CountedTitle({
  title,
  count,
}: {
  readonly title: string;
  readonly count: number | undefined;
}) {
  return (
    <span className="flex items-baseline gap-2">
      {title}
      {count === undefined ? null : (
        <span aria-hidden="true" className="type-label text-subtle-foreground tabular-nums">
          {count}
        </span>
      )}
    </span>
  );
}

/** What ListLoadState reads of a query, a list's or a page-at-a-time one's. */
interface LoadingQuery {
  readonly isPending: boolean;
  /** Whether the first load failed: a refetch that fails behind a loaded list keeps the list. */
  readonly isLoadingError: boolean;
  readonly isFetching: boolean;
  readonly refetch: () => Promise<unknown>;
}

/**
 * What a list shows while it isn't loaded: skeletons in its card, then the error with Try again,
 * in the same place, so nothing jumps when it arrives. Null once it has loaded.
 */
export function ListLoadState({
  query,
  failed,
}: {
  readonly query: LoadingQuery;
  /** What couldn't be loaded: "The rewards couldn't be loaded." */
  readonly failed: string;
}) {
  const { t } = useTranslation("rewards");
  if (query.isLoadingError) {
    return (
      <ErrorState
        title={failed}
        description={t("states.loadFailedHint")}
        onRetry={() => {
          void query.refetch();
        }}
        retryLabel={t("states.retry")}
        retrying={query.isFetching}
      />
    );
  }
  if (query.isPending) {
    return (
      <Card padding="none">
        <LoadingState label={t("states.loading")} slowMessage={t("states.slow")} />
      </Card>
    );
  }
  return null;
}
