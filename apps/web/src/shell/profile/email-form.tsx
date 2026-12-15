import { emailSchema, problemTypes, type Profile } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Field,
  FormDialog,
  Input,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeOwnEmail } from "../../api/profile.ts";
import { ActionRow } from "../action-section.tsx";
import { commonErrorKey, problemTypeOf } from "../errors.ts";

/**
 * The member's own optional email: a row with the address and "Change" (or "Add email"), which
 * opens the form in a dialog. Saving asks for their password first when they haven't signed in
 * recently (the confirm-sign-in dialog of the shell), and then runs again.
 */
export function EmailCard({ profile }: { readonly profile: Profile }) {
  const { t } = useTranslation("accounts");
  const [open, setOpen] = useState(false);
  return (
    <Card title={t("profile.email.title")} padding="none">
      <ActionRow
        title={profile.email ?? t("profile.email.none")}
        description={t("profile.email.rowHint")}
        button={
          <Button
            variant="secondary"
            onClick={() => {
              setOpen(true);
            }}
          >
            {profile.email === null ? t("profile.email.add") : t("profile.email.change")}
          </Button>
        }
      >
        {/* Mounted only while open, so it starts from the saved address each time. */}
        {open ? (
          <EmailDialog
            profile={profile}
            onClose={() => {
              setOpen(false);
            }}
          />
        ) : null}
      </ActionRow>
    </Card>
  );
}

function EmailDialog({
  profile,
  onClose,
}: {
  readonly profile: Profile;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const changeEmail = useChangeOwnEmail();
  const [email, setEmail] = useState(profile.email ?? "");
  const [checked, setChecked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  // Remove spins its own button; Save spins only for a saved address.
  const removing = changeEmail.isPending && changeEmail.variables === null;

  const trimmed = email.trim().toLowerCase();
  const valid = trimmed === "" || emailSchema.safeParse(trimmed).success;

  function save(newEmail: string | null) {
    changeEmail.reset();
    if (newEmail === profile.email) {
      onClose();
      return;
    }
    changeEmail.mutate(newEmail, {
      onSuccess: () => {
        toast.show({
          tone: "success",
          title: newEmail === null ? t("profile.email.removed") : t("profile.email.saved"),
        });
        onClose();
      },
    });
  }

  function submit() {
    if (changeEmail.isPending) return;
    setChecked(true);
    if (!valid) return;
    save(trimmed === "" ? null : trimmed);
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
    <FormDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t("profile.email.dialogTitle")}
      primary={{ label: t("profile.email.save"), loading: changeEmail.isPending && !removing }}
      cancelLabel={t("profile.email.cancel")}
      closeLabel={t("profile.email.close")}
      destructive={
        profile.email === null ? undefined : (
          <Button
            variant="danger-ghost"
            loading={removing}
            disabled={changeEmail.isPending}
            onClick={() => {
              setChecked(false);
              save(null);
            }}
          >
            {t("profile.email.remove")}
          </Button>
        )
      }
      error={formError === undefined ? undefined : <Alert tone="danger">{formError}</Alert>}
      initialFocus={field}
      onSubmit={submit}
    >
      <Field
        label={t("profile.email.label")}
        optional={t("profile.email.optional")}
        hint={t("profile.email.hint")}
        error={fieldError}
      >
        <Input
          ref={field}
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            // The server's verdict was on the address as it was.
            if (changeEmail.isError) changeEmail.reset();
          }}
        />
      </Field>
    </FormDialog>
  );
}

function emailError(error: Error, t: TFunction<"accounts">): string {
  return problemTypeOf(error) === problemTypes.recentSignInRequired
    ? t("profile.email.confirmNeeded")
    : t(commonErrorKey(error), { ns: "common" });
}
