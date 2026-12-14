import { RECOVERY_CODE_COUNT, type SignInMethods } from "@nothomealone/contracts";
import { Alert, Button, Card, Dialog } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../../../api/session.ts";
import { useRegenerateRecoveryCodes } from "../../../api/sign-in-methods.ts";
import { RecoveryCodes } from "../../../shell/second-factor/recovery-codes.tsx";
import { SaveRecoveryCodes } from "../../../shell/second-factor/save-recovery-codes.tsx";
import { writeErrorOf } from "./write-error.ts";

/**
 * The member's recovery codes, which sign in when their passkey or authenticator app is out of
 * reach: how many are left, and new ones in place of them all, shown only this once. They exist
 * only while signing in asks for a second step; an admin whose passkey came before their admin
 * mark saves their first ones here.
 */
export function RecoveryCodesSection({ methods }: { readonly methods: SignInMethods }) {
  const { t } = useTranslation("accounts");
  const session = useSession();
  const regenerate = useRegenerateRecoveryCodes();
  const [confirming, setConfirming] = useState(false);
  const [newCodes, setNewCodes] = useState<readonly string[] | undefined>(undefined);
  // They come with the second step, and go with it.
  const hasSecondFactor = methods.secondStepRequired;
  const required = session.data?.signedIn === true && session.data.member.recoveryCodesRequired;

  if (required) {
    return (
      <Card title={t("recoveryCodes.title")}>
        <div className="flex min-w-0 flex-col gap-4">
          <Alert tone="warning">{t("recoveryCodesPrompt.body", { ns: "common" })}</Alert>
          <SaveRecoveryCodes />
        </div>
      </Card>
    );
  }

  function close() {
    setConfirming(false);
  }

  return (
    <Card title={t("recoveryCodes.title")}>
      <div className="flex min-w-0 flex-col gap-4">
        {newCodes === undefined ? (
          <>
            <p className="m-0 type-body break-words text-muted-foreground">
              {t("signInMethods.recoveryCodes.when")}
            </p>
            <p className="m-0 type-body break-words text-muted-foreground">
              {hasSecondFactor
                ? t("signInMethods.recoveryCodes.left", {
                    count: methods.recoveryCodesLeft,
                    total: RECOVERY_CODE_COUNT,
                  })
                : t("signInMethods.recoveryCodes.none")}
            </p>
            {hasSecondFactor && methods.recoveryCodesLeft <= 2 ? (
              <Alert tone="warning">{t("signInMethods.recoveryCodes.runningOut")}</Alert>
            ) : null}
            {hasSecondFactor ? (
              <div>
                <Button
                  variant="secondary"
                  onClick={() => {
                    regenerate.reset();
                    setConfirming(true);
                  }}
                >
                  {t("signInMethods.recoveryCodes.regenerate")}
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <RecoveryCodes
            codes={newCodes}
            continueLabel={t("signInMethods.done")}
            onContinue={() => {
              setNewCodes(undefined);
            }}
          />
        )}
        {regenerate.error === null ? null : (
          <Alert tone="danger">{writeErrorOf(regenerate.error, t)}</Alert>
        )}
      </div>
      <Dialog
        open={confirming}
        title={t("signInMethods.recoveryCodes.regenerateDialog.title")}
        description={t("signInMethods.recoveryCodes.regenerateDialog.body")}
        closeLabel={t("signInMethods.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("signInMethods.cancel")}
            </Button>
            <Button
              loading={regenerate.isPending}
              onClick={() => {
                regenerate.mutate(undefined, {
                  onSuccess: ({ recoveryCodes }) => {
                    setNewCodes(recoveryCodes);
                  },
                  onSettled: close,
                });
              }}
            >
              {t("signInMethods.recoveryCodes.regenerateDialog.confirm")}
            </Button>
          </>
        }
      />
    </Card>
  );
}
