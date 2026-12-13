import { Alert, PageHeader } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useOwnProfile } from "../../api/profile.ts";
import { ProfileForm } from "../../shell/profile/profile-form.tsx";

/** Account › Profile: how the family sees the member, their language and their email. */
export function ProfilePage() {
  const { t } = useTranslation("accounts");
  const profile = useOwnProfile();
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title={t("profile.title")} description={t("profile.intro")} />
      {profile.isError ? <Alert tone="danger">{t("profile.loadFailed")}</Alert> : null}
      {profile.isSuccess ? <ProfileForm profile={profile.data} /> : null}
    </div>
  );
}
