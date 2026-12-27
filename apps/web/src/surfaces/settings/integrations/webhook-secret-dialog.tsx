import { Alert } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { ShownOnceDialog, ShownOnceValue } from "../../../shell/shown-once.tsx";

interface WebhookSecretDialogProps {
  readonly secret: string;
  /** Whether the secret replaces one, which signs too for a day. */
  readonly replaced: boolean;
  readonly onDone: () => void;
}

/** A webhook's signing secret, shown this once. Only Done closes it. */
export function WebhookSecretDialog({ secret, replaced, onDone }: WebhookSecretDialogProps) {
  const { t } = useTranslation("webhooks");
  const words = replaced ? "replaced" : "ready";
  return (
    <ShownOnceDialog
      title={t(`secret.${words}Title`)}
      description={t(`secret.${words}Body`)}
      doneLabel={t("secret.done")}
      doneVariant="primary"
      onDone={onDone}
    >
      <div className="flex min-w-0 flex-col gap-4 pb-1">
        <ShownOnceValue
          value={secret}
          copyVariant="secondary"
          messages={{
            label: t("secret.label"),
            copy: t("secret.copy"),
            copied: t("secret.copied"),
            copyFailed: t("secret.copyFailed"),
          }}
        />
        <Alert tone="warning" title={t("secret.onceTitle")}>
          {t("secret.onceBody")}
        </Alert>
      </div>
    </ShownOnceDialog>
  );
}
