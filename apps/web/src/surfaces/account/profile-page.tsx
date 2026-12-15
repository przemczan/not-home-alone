import { problemTypes } from "@nothomealone/contracts";
import { Card, ErrorState, LoadingState } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useDeleteOwnAccount } from "../../api/member-management.ts";
import { useOwnProfile } from "../../api/profile.ts";
import { useSession } from "../../api/session.ts";
import { ConfirmedAction, SectionGroup } from "../../shell/action-section.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { ProfileForm } from "../../shell/profile/profile-form.tsx";
import { useLeaveSignedOut } from "../../shell/use-leave-signed-out.ts";
import { AccountLayout } from "./account-layout.tsx";

/**
 * Account › Profile: how the family sees the member, their language and their email, each card
 * saving on its own; and, for a Parent, deleting their own account.
 */
export function ProfilePage() {
  const { t } = useTranslation("accounts");
  const profile = useOwnProfile();
  const session = useSession();
  const parent = session.data?.signedIn === true && session.data.member.role === "parent";
  return (
    <AccountLayout current="profile" intro={t("profile.intro")}>
      {profile.isSuccess ? (
        <ProfileForm profile={profile.data} />
      ) : (
        // The cards wait in one card's place, so the page doesn't jump when they come.
        <Card>
          {profile.isError ? (
            <ErrorState
              title={t("profile.loadFailed")}
              retryLabel={t("states.tryAgain")}
              retrying={profile.isFetching}
              onRetry={() => {
                void profile.refetch();
              }}
            />
          ) : (
            <LoadingState label={t("states.loading")} rows={3} slowMessage={t("states.slow")} />
          )}
        </Card>
      )}
      {profile.isSuccess && parent ? <DeleteAccountSection /> : null}
    </AccountLayout>
  );
}

/** A Parent deletes their own account, unless they are the family's last admin; a Child can't. */
function DeleteAccountSection() {
  const { t } = useTranslation("accounts");
  const leave = useLeaveSignedOut();
  const deleteAccount = useDeleteOwnAccount();
  return (
    <SectionGroup title={t("profile.deleteAccount.title")}>
      <ConfirmedAction
        title={t("profile.deleteAccount.rowTitle")}
        description={t("profile.deleteAccount.description")}
        action={t("profile.deleteAccount.action")}
        variant="danger-ghost"
        confirmTitle={t("profile.deleteAccount.confirmTitle")}
        confirmBody={t("profile.deleteAccount.confirmBody")}
        confirmAction={t("profile.deleteAccount.confirm")}
        danger
        pending={deleteAccount.isPending}
        error={deleteError(deleteAccount.error, t)}
        onOpen={() => {
          deleteAccount.reset();
        }}
        confirm={{
          run: (close) => {
            deleteAccount.mutate(undefined, {
              // The server cleared the session cookie: this device is signed out, and no admin is
              // missing, as the last one can't leave.
              onSuccess: () => {
                void leave({ signedIn: false, needsSetup: false, secondFactorPending: null });
              },
              onError: close,
            });
          },
        }}
      />
    </SectionGroup>
  );
}

/** The words for a refused deletion: the last admin's own, else as any other failed action. */
function deleteError(error: Error | null, t: TFunction<"accounts">): string | undefined {
  if (error === null) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.lastAdmin:
      return t("profile.deleteAccount.lastAdmin");
    case problemTypes.recentSignInRequired:
      return t("profile.deleteAccount.confirmNeeded");
    case problemTypes.forbidden:
      return t("profile.deleteAccount.forbidden");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}
