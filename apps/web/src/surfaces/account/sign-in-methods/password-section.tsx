import type { SignInMethods } from "@nothomealone/contracts";
import { Alert, Button, Card, Dialog, PasswordInput, useToast } from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useChangePassword, useRemovePassword } from "../../../api/sign-in-methods.ts";
import { usePasswordRevealLabels } from "../../../shell/password-reveal-labels.ts";
import { passwordLengthRejection, passwordRejectionsOf } from "../../../shell/password-rules.ts";
import { writeErrorOf } from "./write-error.ts";

/**
 * The member's password: change it, which signs their other devices out, or remove it while they
 * have another way of signing in.
 */
export function PasswordSection({ methods }: { readonly methods: SignInMethods }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const removePassword = useRemovePassword();
  const [changing, setChanging] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const hasPassword = methods.methods.some((method) => method.kind === "password");
  // Its last way of signing in can't go; the server says so too.
  const onlyMethod = hasPassword && methods.methods.length === 1;
  const onlyMethodId = useId();

  return (
    <Card title={t("signInMethods.password.title")}>
      <div className="flex min-w-0 flex-col gap-4">
        <p className="m-0 type-body break-words text-muted-foreground">
          {hasPassword ? t("signInMethods.password.body") : t("signInMethods.password.none")}
        </p>
        {changing ? (
          <ChangePasswordForm
            onDone={() => {
              setChanging(false);
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setChanging(true);
                removePassword.reset();
              }}
            >
              {hasPassword ? t("signInMethods.password.change") : t("signInMethods.password.set")}
            </Button>
            {hasPassword ? (
              <Button
                variant="danger-ghost"
                disabled={onlyMethod}
                aria-describedby={onlyMethod ? onlyMethodId : undefined}
                onClick={() => {
                  setConfirmingRemove(true);
                }}
              >
                {t("signInMethods.password.remove")}
              </Button>
            ) : null}
          </div>
        )}
        {onlyMethod && !changing ? (
          <p id={onlyMethodId} className="m-0 type-body-sm break-words text-subtle-foreground">
            {t("signInMethods.password.onlyMethod")}
          </p>
        ) : null}
        {removePassword.error === null ? null : (
          <Alert tone="danger">{writeErrorOf(removePassword.error, t)}</Alert>
        )}
      </div>
      <Dialog
        open={confirmingRemove}
        tone="danger"
        title={t("signInMethods.password.removeDialog.title")}
        description={t("signInMethods.password.removeDialog.body")}
        closeLabel={t("signInMethods.close")}
        onClose={() => {
          setConfirmingRemove(false);
        }}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirmingRemove(false);
              }}
            >
              {t("signInMethods.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={removePassword.isPending}
              onClick={() => {
                removePassword.mutate(undefined, {
                  onSuccess: () => {
                    toast.show({ tone: "success", title: t("signInMethods.password.removed") });
                  },
                  onSettled: () => {
                    setConfirmingRemove(false);
                  },
                });
              }}
            >
              {t("signInMethods.password.remove")}
            </Button>
          </>
        }
      />
    </Card>
  );
}

function ChangePasswordForm({ onDone }: { readonly onDone: () => void }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const changePassword = useChangePassword();
  const revealLabels = usePasswordRevealLabels();
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);
  const lengthRejection = passwordLengthRejection(password);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (lengthRejection !== undefined) return;
    changePassword.mutate(password, {
      onSuccess: () => {
        toast.show({ tone: "success", title: t("signInMethods.password.changed") });
        onDone();
      },
    });
  }

  const rejections = passwordRejectionsOf(changePassword.error);
  const passwordError =
    checked && lengthRejection !== undefined
      ? t(`passwordRejected.${lengthRejection}`)
      : rejections.length > 0
        ? rejections.map((reason) => t(`passwordRejected.${reason}`)).join(" ")
        : undefined;
  const formError =
    changePassword.error === null || rejections.length > 0
      ? undefined
      : writeErrorOf(changePassword.error, t);

  return (
    <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
      <PasswordInput
        label={t("signInMethods.password.newLabel")}
        autoComplete="new-password"
        revealLabels={revealLabels}
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
        }}
        hint={`${t("passwordHint")} ${t("signInMethods.password.othersSignedOut")}`}
        error={passwordError}
      />
      {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" loading={changePassword.isPending}>
          {t("signInMethods.password.save")}
        </Button>
        <Button variant="ghost" disabled={changePassword.isPending} onClick={onDone}>
          {t("signInMethods.cancel")}
        </Button>
      </div>
    </form>
  );
}
