import { problemTypes } from "@nothomealone/contracts";
import { Card } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

/** The words for a failed action: why the server refused it, or the common words for an error. */
export function actionError(error: Error | null, t: TFunction<"accounts">): string | undefined {
  if (error === null) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.recentSignInRequired:
      return t("member.errors.confirmNeeded");
    case problemTypes.lastAdmin:
      return t("member.errors.lastAdmin");
    case problemTypes.forbidden:
      return t("member.errors.forbidden");
    case problemTypes.notFound:
      return t("member.errors.notFound");
    case problemTypes.moduleNotFound:
      return t("member.errors.moduleNotFound");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}

/** A section's Card: its title, an optional line under it, then its action rows. */
export function MemberCard({
  title,
  subtitle,
  children,
}: {
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <Card title={title} {...(subtitle === undefined ? {} : { subtitle })} padding="none">
      <div className="flex min-w-0 flex-col">{children}</div>
    </Card>
  );
}
