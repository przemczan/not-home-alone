import { Alert, Button, Checkbox, Icon, useToast } from "@nothomealone/design-system";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

/** The name the downloaded codes are saved under. */
export const RECOVERY_CODES_FILE_NAME = "nothomealone-recovery-codes.txt";

interface RecoveryCodesProps {
  /** The member's 10 new recovery codes, shown only this once. */
  readonly codes: readonly string[];
  /** The button that goes on once the member says they saved them. */
  readonly continueLabel: string;
  readonly onContinue: () => void;
}

/**
 * New recovery codes, shown only this once: the member copies or downloads them, says they saved
 * them, and only then goes on. Set-up and Account › Sign-in methods both show them so.
 */
export function RecoveryCodes({ codes, continueLabel, onContinue }: RecoveryCodesProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const listId = useId();
  const [saved, setSaved] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopyFailed(false);
      toast.show({ tone: "success", title: t("recoveryCodes.copied") });
    } catch {
      setCopyFailed(true);
    }
  }

  function download() {
    const text = [t("recoveryCodes.fileHeading"), t("recoveryCodes.fileNote"), "", ...codes, ""];
    const url = URL.createObjectURL(new Blob([text.join("\n")], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = RECOVERY_CODES_FILE_NAME;
    link.click();
    // Revoked once the click's download has started: some browsers cancel it when revoked at once.
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 0);
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="m-0 type-body break-words text-muted-foreground">{t("recoveryCodes.intro")}</p>
      <p id={listId} className="sr-only">
        {t("recoveryCodes.listLabel")}
      </p>
      <ol
        aria-labelledby={listId}
        className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 rounded-lg border border-solid border-border bg-muted p-4 font-mono type-body text-foreground"
      >
        {codes.map((code) => (
          <li key={code} className="break-all">
            {code}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          iconLeft={<Icon name="copy" size={14} />}
          onClick={() => {
            void copy();
          }}
        >
          {t("recoveryCodes.copy")}
        </Button>
        <Button
          variant="secondary"
          iconLeft={<Icon name="download" size={14} />}
          onClick={download}
        >
          {t("recoveryCodes.download")}
        </Button>
      </div>
      {copyFailed ? <Alert tone="danger">{t("recoveryCodes.copyFailed")}</Alert> : null}
      <Checkbox label={t("recoveryCodes.saved")} checked={saved} onChange={setSaved} />
      <Button variant="accent" disabled={!saved} onClick={onContinue}>
        {continueLabel}
      </Button>
    </div>
  );
}
