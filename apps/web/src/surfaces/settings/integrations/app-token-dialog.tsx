import type { ConnectionWithToken } from "@nothomealone/contracts";
import { Alert } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { ShownOnceDialog, ShownOnceValue } from "../../../shell/shown-once.tsx";

interface AppTokenDialogProps {
  readonly made: ConnectionWithToken;
  /** Whether the token replaces one, so the app knows the address already. */
  readonly replaced: boolean;
  readonly onDone: () => void;
}

/** An app's token, shown this once, with the server's address for a new app. Only Done closes it. */
export function AppTokenDialog({ made, replaced, onDone }: AppTokenDialogProps) {
  const { t } = useTranslation();
  const { name } = made.connection;
  const copying = {
    copied: t("settings.integrations.apps.copied"),
    copyFailed: t("settings.integrations.apps.copyFailed"),
  };
  return (
    <ShownOnceDialog
      title={
        replaced
          ? t("settings.integrations.apps.replacedTitle", { name })
          : t("settings.integrations.apps.readyTitle", { name })
      }
      description={
        replaced
          ? t("settings.integrations.apps.replacedBody", { name })
          : t("settings.integrations.apps.readyBody")
      }
      doneLabel={t("settings.integrations.apps.done")}
      doneVariant="primary"
      onDone={onDone}
    >
      <div className="flex min-w-0 flex-col gap-4 pb-1">
        {replaced ? null : (
          <ShownOnceValue
            // The server answers a browser only at its public address, so this page is on it.
            value={window.location.origin}
            copyVariant="secondary"
            messages={{
              label: t("settings.integrations.apps.address"),
              copy: t("settings.integrations.apps.copyAddress"),
              ...copying,
            }}
          />
        )}
        <ShownOnceValue
          value={made.token}
          copyVariant="secondary"
          messages={{
            label: t("settings.integrations.apps.token"),
            copy: t("settings.integrations.apps.copyToken"),
            ...copying,
          }}
        />
        <Alert tone="warning" title={t("settings.integrations.apps.onceTitle")}>
          {t("settings.integrations.apps.onceBody")}
        </Alert>
      </div>
    </ShownOnceDialog>
  );
}
