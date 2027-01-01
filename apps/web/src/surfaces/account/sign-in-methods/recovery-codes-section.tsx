import { RECOVERY_CODE_COUNT, type SignInMethods } from "@nothomealone/contracts";
import { Alert, Button, Card, FormDialog } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../../../api/session.ts";
import { useRegenerateRecoveryCodes } from "../../../api/sign-in-methods.ts";
import { SaveRecoveryCodes } from "../../../shell/second-factor/save-recovery-codes.tsx";
import { ActionRow } from "./method-parts.tsx";
import { RecoveryCodesDialog } from "./recovery-codes-dialog.tsx";
import { writeErrorOf } from "./write-error.ts";

/**
 * The member's recovery codes, which sign in when their passkey or authenticator app is out of
 * reach: how many are left, and new ones in place of them all, in two steps: first what that
 * means, then the codes, shown only this once. They exist only while signing in asks for a second
 * step; an admin whose passkey came before their admin mark saves their first ones here.
 */
export function RecoveryCodesSection({ methods }: { readonly methods: SignInMethods }) {
  const { t } = useTranslation("accounts");
  const session = useSession();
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

  return (
    <Card title={t("recoveryCodes.title")} subtitle={t("signInMethods.recoveryCodes.description")}>
      <div className="flex min-w-0 flex-col gap-4">
        {hasSecondFactor ? (
          <>
            <ActionRow
              title={t("signInMethods.recoveryCodes.left", {
                count: methods.recoveryCodesLeft,
                total: RECOVERY_CODE_COUNT,
              })}
              description={t("signInMethods.recoveryCodes.leftHint")}
            >
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirming(true);
                }}
              >
                {t("signInMethods.recoveryCodes.regenerate")}
              </Button>
            </ActionRow>
            {methods.recoveryCodesLeft <= 2 ? (
              <Alert tone="warning">{t("signInMethods.recoveryCodes.runningOut")}</Alert>
            ) : null}
          </>
        ) : (
          <>
            <p className="m-0 type-body break-words text-muted-foreground">
              {t("signInMethods.recoveryCodes.none")}
            </p>
            <p className="m-0 type-body-sm break-words text-subtle-foreground">
              {t("signInMethods.recoveryCodes.when")}
            </p>
          </>
        )}
      </div>
      {confirming ? (
        <RegenerateDialog
          onClose={() => {
            setConfirming(false);
          }}
          onMade={(codes) => {
            setConfirming(false);
            setNewCodes(codes);
          }}
        />
      ) : null}
      <RecoveryCodesDialog
        codes={newCodes}
        onDone={() => {
          setNewCodes(undefined);
        }}
      />
    </Card>
  );
}

interface RegenerateDialogProps {
  readonly onClose: () => void;
  readonly onMade: (codes: readonly string[]) => void;
}

/** The first step: what new codes mean, and "Create new codes". A refusal stays in it. */
function RegenerateDialog({ onClose, onMade }: RegenerateDialogProps) {
  const { t } = useTranslation("accounts");
  const regenerate = useRegenerateRecoveryCodes();
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // Closed mid-save, the new codes, which replace every old one, would never be shown.
        if (!open && !regenerate.isPending) onClose();
      }}
      title={t("signInMethods.recoveryCodes.regenerateDialog.title")}
      description={t("signInMethods.recoveryCodes.regenerateDialog.body")}
      primary={{
        label: t("signInMethods.recoveryCodes.regenerateDialog.confirm"),
        loading: regenerate.isPending,
      }}
      cancelLabel={t("signInMethods.cancel")}
      closeLabel={t("signInMethods.close")}
      error={
        regenerate.error === null ? null : (
          <Alert tone="danger">{writeErrorOf(regenerate.error, t)}</Alert>
        )
      }
      onSubmit={() => {
        regenerate.mutate(undefined, {
          onSuccess: ({ recoveryCodes }) => {
            onMade(recoveryCodes);
          },
        });
      }}
    />
  );
}
