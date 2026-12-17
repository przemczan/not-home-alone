import { Alert } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useOutboxCount } from "../../api/offline/outbox.ts";
import { useOnline } from "../../shell/use-online.ts";

/**
 * Offline, says so on the shopping list's screens, with how many of the member's changes wait in
 * the outbox to be sent once the device is back online. Online, nothing.
 */
export function OfflineBanner() {
  const { t } = useTranslation("shopping-list");
  const online = useOnline();
  const waiting = useOutboxCount();
  if (online) return null;
  return (
    <Alert tone="warning">
      {waiting === 0 ? t("offline.banner") : t("offline.bannerWithChanges", { count: waiting })}
    </Alert>
  );
}
