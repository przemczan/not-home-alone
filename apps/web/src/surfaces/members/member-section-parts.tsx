import { problemTypes } from "@nothomealone/contracts";
import { Card } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, type ReactNode } from "react";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

/** A section's heading, its actions in a Card one under another, and what an action answered. */
export function SectionGroup({
  title,
  after,
  children,
}: {
  readonly title: string;
  readonly after?: ReactNode;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-fg-1">
        {title}
      </h2>
      <Card padding="none">
        <div className="flex min-w-0 flex-col">{children}</div>
      </Card>
      {after}
    </section>
  );
}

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
