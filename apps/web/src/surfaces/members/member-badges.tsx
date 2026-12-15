import type { Member, MemberState } from "@nothomealone/contracts";
import { Badge, type BadgeProps } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";

const stateTones = {
  "setup-pending": "warning",
  disabled: "danger",
  removed: "neutral",
} as const satisfies Record<Exclude<MemberState, "active">, BadgeProps["tone"]>;

/** The member's role, admin mark and, unless they're active, why they can't sign in. */
export function MemberBadges({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge>{t(`roles.${member.role}`)}</Badge>
      {member.isAdmin ? <Badge tone="accent">{t("admin")}</Badge> : null}
      {member.state === "active" ? null : (
        <Badge tone={stateTones[member.state]} dot>
          {t(`members.state.${member.state}`)}
        </Badge>
      )}
    </span>
  );
}
