import { Alert } from "@nothomealone/design-system";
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
  const profile = useMemberProfile(member.id);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {profile.isError ? <Alert tone="danger">{t("profile.loadFailed")}</Alert> : null}
      {profile.isSuccess ? <ProfileForm profile={profile.data} memberId={member.id} /> : null}
    </div>
  );
}
