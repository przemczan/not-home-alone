import { Alert } from "@nothomealone/design-system";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useMemberProfile } from "../../api/profile.ts";
import { ProfileForm } from "../../shell/profile/profile-form.tsx";
import type { MemberSectionProps } from "./member-sections.tsx";

/**
 * The profile of a member the viewer manages: a Parent a Child's, an admin anyone's. The same form
 * as the member's own, without their email and language, which only they change.
 */
export function ProfileSection({ member }: MemberSectionProps) {
  const { t } = useTranslation("accounts");
  const headingId = useId();
  const profile = useMemberProfile(member.id);
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-foreground">
        {t("member.profile.title")}
      </h2>
      {profile.isError ? <Alert tone="danger">{t("profile.loadFailed")}</Alert> : null}
      {profile.isSuccess ? <ProfileForm profile={profile.data} memberId={member.id} /> : null}
    </section>
  );
}
