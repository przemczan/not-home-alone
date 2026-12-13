import { Alert, Button, PasswordInput } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useReplaceOneTimePassword } from "../../api/member-management.ts";
import { clearOfflineData } from "../../api/offline/clear-offline-data.ts";
import { forgetMember, useSession, useSignOut } from "../../api/session.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { SignedOutCard } from "../../shell/signed-out-card.tsx";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";

/**
 * Account › New password: a member signed in with a one-time password chooses their own before
 * anything else; the guard keeps them here until they have.
 */
export function NewPasswordPage() {
  const session = useSession();
  // Signed out, the guard leads to sign-in instead.
  if (session.data?.signedIn !== true) return null;
  // Done, or never needed: nothing to replace.
  if (!session.data.member.passwordChangeRequired) return <Navigate to="/" replace />;
  return <NewPasswordForm />;
}

function NewPasswordForm() {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const replace = useReplaceOneTimePassword();
  const signOut = useSignOut();
  const queryClient = useQueryClient();
  const revealLabels = usePasswordRevealLabels();
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);
  const lengthRejection = passwordLengthRejection(password);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (lengthRejection !== undefined) return;
    replace.mutate(password, {
      onSuccess: () => {
        void navigate({ to: "/", replace: true });
      },
    });
  }

  const rejections = passwordRejectionsOf(replace.error);
  const passwordError =
    checked && lengthRejection !== undefined
      ? t(`passwordRejected.${lengthRejection}`)
      : rejections.length > 0
        ? rejections.map((reason) => t(`passwordRejected.${reason}`)).join(" ")
        : undefined;
  const formError =
    replace.error === null || rejections.length > 0
      ? undefined
      : t(commonErrorKey(replace.error), { ns: "common" });

  return (
    <SignedOutCard title={t("newPassword.title")} description={t("newPassword.intro")}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <PasswordInput
          label={t("newPassword.label")}
          autoComplete="new-password"
          revealLabels={revealLabels}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
          hint={t("passwordHint")}
          error={passwordError}
        />
        {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
        <Button type="submit" variant="accent" size="lg" fullWidth loading={replace.isPending}>
          {t("newPassword.submit")}
        </Button>
        <Button
          variant="ghost"
          fullWidth
          loading={signOut.isPending}
          onClick={() => {
            signOut.mutate(undefined, {
              // Forgotten first, as the guard leads back here while the session still asks for a
              // new password; signed out, it leads to sign-in.
              onSuccess: (signedOut) => {
                forgetMember(queryClient, signedOut);
                void clearOfflineData();
              },
            });
          }}
        >
          {t("signOut", { ns: "common" })}
        </Button>
      </form>
    </SignedOutCard>
  );
}
