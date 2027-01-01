import { breakpointQueries, Dialog, Drawer, useMediaQuery } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { RecoveryCodes } from "../../../shell/second-factor/recovery-codes.tsx";

interface RecoveryCodesDialogProps {
  /** The member's new codes, shown only this once; the dialog is closed without them. */
  readonly codes: readonly string[] | undefined;
  /** Once the member said they saved them and pressed Done. */
  readonly onDone: () => void;
}

/**
 * New recovery codes, after "Create new codes" or with an admin's first passkey or app: a dialog from
 * 768px and a sheet below it, as a FormDialog opens. It can't be dismissed: no Cancel, no ✕, and
 * Escape, a click outside or a drag down do nothing (Dialog and Drawer without `onClose`), as the
 * codes are never shown again; only RecoveryCodes' own Done, once they're saved, closes it. Not a
 * FormDialog, which always has a Cancel and a ✕.
 */
export function RecoveryCodesDialog({ codes, onDone }: RecoveryCodesDialogProps) {
  const { t } = useTranslation("accounts");
  const wide = useMediaQuery(breakpointQueries.md);
  const shared = { open: codes !== undefined, title: t("signInMethods.recoveryCodes.saveTitle") };
  const body =
    codes === undefined ? null : (
      <RecoveryCodes codes={codes} continueLabel={t("signInMethods.done")} onContinue={onDone} />
    );
  return wide ? (
    <Dialog {...shared} className="w-form">
      {body}
    </Dialog>
  ) : (
    <Drawer {...shared} placement="bottom">
      {body}
    </Drawer>
  );
}
