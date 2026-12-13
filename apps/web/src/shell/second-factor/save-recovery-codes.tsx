import { problemTypes } from "@nothomealone/contracts";
import { Alert, Button } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useRefreshSignInMethods,
  useSaveRequiredRecoveryCodes,
} from "../../api/sign-in-methods.ts";
import { commonErrorKey, problemTypeOf } from "../errors.ts";
import { RecoveryCodes } from "./recovery-codes.tsx";

/**
 * An admin's first recovery codes, as one whose passkey came before their admin mark still needs
 * them: makes the 10 codes, shows them this once, and only once the member says they saved them
 * asks for the session again, which then lets them act as an admin.
 */
export function SaveRecoveryCodes() {
  const { t } = useTranslation();
  const save = useSaveRequiredRecoveryCodes();
  const refresh = useRefreshSignInMethods();
  const [codes, setCodes] = useState<readonly string[] | undefined>(undefined);

  if (codes !== undefined) {
    return (
      <RecoveryCodes
        codes={codes}
        continueLabel={t("recoveryCodesPrompt.done")}
        onContinue={() => {
          void refresh();
        }}
      />
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {save.error === null ? null : (
        <Alert tone="danger">
          {problemTypeOf(save.error) === problemTypes.recentSignInRequired
            ? t("signInMethods.confirmNeeded", { ns: "accounts" })
            : t(commonErrorKey(save.error))}
        </Alert>
      )}
      <div>
        <Button
          variant="primary"
          loading={save.isPending}
          onClick={() => {
            save.mutate(undefined, {
              onSuccess: ({ recoveryCodes }) => {
                setCodes(recoveryCodes);
              },
            });
          }}
        >
          {t("recoveryCodesPrompt.action")}
        </Button>
      </div>
    </div>
  );
}
