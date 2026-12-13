import { emailSchema, problemTypes, type Profile } from "@nothomealone/contracts";
import { Alert, Button, Card, Input, useToast } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useChangeOwnEmail } from "../../api/profile.ts";
import { commonErrorKey, problemTypeOf } from "../errors.ts";

/**
 * The member's own optional email, saved on its own: changing it asks for their password first
 * when they haven't signed in recently (the confirm-sign-in dialog of the shell).
 */
export function EmailForm({ profile }: { readonly profile: Profile }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const changeEmail = useChangeOwnEmail();
  const [email, setEmail] = useState(profile.email ?? "");
  const [checked, setChecked] = useState(false);

  const trimmed = email.trim().toLowerCase();
  const valid = trimmed === "" || emailSchema.safeParse(trimmed).success;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    changeEmail.reset();
    if (!valid) return;
    const newEmail = trimmed === "" ? null : trimmed;
    if (newEmail === profile.email) return;
    changeEmail.mutate(newEmail, {
      onSuccess: () => {
        setChecked(false);
        toast.show({
          tone: "success",
          title: newEmail === null ? t("profile.email.removed") : t("profile.email.saved"),
        });
      },
    });
  }

  const errorType = problemTypeOf(changeEmail.error);
  const fieldError =
    checked && !valid
      ? t("profile.email.invalid")
      : errorType === problemTypes.emailTaken
        ? t("profile.email.taken")
        : errorType === problemTypes.validationFailed
          ? t("profile.email.invalid")
          : undefined;
  const formError =
    changeEmail.error === null || fieldError !== undefined
      ? undefined
      : emailError(changeEmail.error, t);

  return (
    <Card title={t("profile.email.title")}>
      <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
        <Input
          label={t("profile.email.label")}
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
          hint={t("profile.email.hint")}
          error={fieldError}
        />
        {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
        <div>
          <Button type="submit" variant="secondary" loading={changeEmail.isPending}>
            {t("profile.email.save")}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function emailError(error: Error, t: TFunction<"accounts">): string {
  return problemTypeOf(error) === problemTypes.recentSignInRequired
    ? t("profile.email.confirmNeeded")
    : t(commonErrorKey(error), { ns: "common" });
}
