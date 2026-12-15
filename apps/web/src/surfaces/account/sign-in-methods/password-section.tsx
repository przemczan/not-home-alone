import type { SignInMethods } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  FormDialog,
  PasswordInput,
  useToast,
} from "@nothomealone/design-system";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangePassword, useRemovePassword } from "../../../api/sign-in-methods.ts";
import { usePasswordRevealLabels } from "../../../shell/password-reveal-labels.ts";
import { passwordLengthRejection, passwordRejectionsOf } from "../../../shell/password-rules.ts";
import { ActionRow, RowAction } from "./method-parts.tsx";
import { writeErrorOf } from "./write-error.ts";

/**
 * The member's password: change or set it in a FormDialog, which signs their other devices out,
 * or remove it while they have another way of signing in.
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

  return (
    <Card title={t("signInMethods.password.title")}>
      <div className="flex min-w-0 flex-col gap-4">
        <ActionRow
          title={hasPassword ? t("signInMethods.password.body") : t("signInMethods.password.none")}
          description={
            hasPassword
              ? t("signInMethods.password.bodyHint")
              : t("signInMethods.password.noneHint")
          }
        >
          <Button
            variant="secondary"
            onClick={() => {
              removePassword.reset();
              setChanging(true);
            }}
          >
            {hasPassword ? t("signInMethods.password.change") : t("signInMethods.password.set")}
          </Button>
          {hasPassword ? (
            <RowAction
              label={t("signInMethods.password.remove")}
              hint={
                onlyMethod
                  ? t("signInMethods.password.onlyMethod")
                  : t("signInMethods.password.remove")
              }
              icon="trash-2"
              danger
              disabled={onlyMethod}
              onClick={() => {
                setConfirmingRemove(true);
              }}
            />
          ) : null}
        </ActionRow>
        {onlyMethod ? (
          <p className="m-0 type-body-sm break-words text-subtle-foreground">
            {t("signInMethods.password.onlyMethod")}
          </p>
        ) : null}
        {removePassword.error === null ? null : (
          <Alert tone="danger">{writeErrorOf(removePassword.error, t)}</Alert>
        )}
      </div>
      {/* Mounted only while open, so each opening starts from an empty field. */}
      {changing ? (
        <ChangePasswordDialog
          setting={!hasPassword}
          onClose={() => {
            setChanging(false);
          }}
        />
      ) : null}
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

interface ChangePasswordDialogProps {
  /** True when the member has no password yet, so sets one rather than changes it. */
  readonly setting: boolean;
  readonly onClose: () => void;
}

function ChangePasswordDialog({ setting, onClose }: ChangePasswordDialogProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const changePassword = useChangePassword();
  const revealLabels = usePasswordRevealLabels();
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const lengthRejection = passwordLengthRejection(password);

  function submit() {
    setChecked(true);
    if (lengthRejection !== undefined) return;
    changePassword.mutate(password, {
      onSuccess: () => {
        toast.show({ tone: "success", title: t("signInMethods.password.changed") });
        onClose();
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
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        setting ? t("signInMethods.password.setTitle") : t("signInMethods.password.changeTitle")
      }
      primary={{
        label: setting ? t("signInMethods.password.set") : t("signInMethods.password.change"),
        loading: changePassword.isPending,
      }}
      cancelLabel={t("signInMethods.cancel")}
      closeLabel={t("signInMethods.close")}
      error={formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
      initialFocus={field}
      onSubmit={submit}
    >
      <PasswordInput
        ref={field}
        label={t("signInMethods.password.newLabel")}
        autoComplete="new-password"
        revealLabels={revealLabels}
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          // The server's rejection was of the password as it was.
          if (rejections.length > 0) changePassword.reset();
        }}
        hint={`${t("passwordHint")} ${t("signInMethods.password.othersSignedOut")}`}
        error={passwordError}
      />
    </FormDialog>
  );
}
