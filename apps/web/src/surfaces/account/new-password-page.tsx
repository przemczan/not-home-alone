import { Button, PasswordInput } from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useReplaceOneTimePassword } from "../../api/member-management.ts";
import { clearOfflineData } from "../../api/offline/clear-offline-data.ts";
import { forgetMember, useSession, useSignOut } from "../../api/session.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { SignedOutActions, SignedOutCard, SignedOutForm } from "../../shell/signed-out-card.tsx";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";
import { useFieldValidation } from "../../shell/use-field-validation.ts";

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
  const validation = useFieldValidation<"password">();
  const lengthRejection = passwordLengthRejection(password);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    validation.checkAll(["password"]);
    if (lengthRejection !== undefined) return;
    replace.mutate(password, {
      onSuccess: () => {
        void navigate({ to: "/", replace: true });
      },
      onError: validation.focusFirstError,
    });
  }

  const rejections = passwordRejectionsOf(replace.error);
  const passwordError =
    validation.shows("password") && lengthRejection !== undefined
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
      <SignedOutForm formRef={validation.formRef} busy={replace.isPending} onSubmit={submit}>
        <PasswordInput
          label={t("newPassword.label")}
          autoComplete="new-password"
          revealLabels={revealLabels}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            validation.changed("password");
            // The server's rejection was of the password as it was.
            if (rejections.length > 0) replace.reset();
          }}
          onBlur={() => {
            validation.blurred("password");
          }}
          hint={t("passwordHint")}
          error={passwordError}
        />
        <SignedOutActions
          error={formError}
          far={
            <Button
              variant="ghost"
              loading={signOut.isPending}
              onClick={() => {
                signOut.mutate(undefined, {
                  // Forgotten first, as the guard leads back here while the session still asks for
                  // a new password; signed out, it leads to sign-in.
                  onSuccess: (signedOut) => {
                    forgetMember(queryClient, signedOut);
                    void clearOfflineData();
                  },
                });
              }}
            >
              {t("signOut", { ns: "common" })}
            </Button>
          }
          primary={
            <Button type="submit" size="lg" loading={replace.isPending}>
              {t("newPassword.submit")}
            </Button>
          }
        />
      </SignedOutForm>
    </SignedOutCard>
  );
}
