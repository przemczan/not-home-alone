import { problemTypes } from "@nothomealone/contracts";
import { Icon } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { memberName } from "../../shell/member-name.ts";
import { rewardsPath } from "../../shell/rewards-paths.ts";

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

/** Back to the rewards: a 44px-high link with an arrow. */
export function BackLink() {
  const { t } = useTranslation("rewards");
  return (
    <Link
      to={rewardsPath}
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-muted-foreground no-underline hover:text-foreground"
    >
      <Icon name="arrow-left" size={16} />
      {t("points.backToRewards")}
    </Link>
  );
}
