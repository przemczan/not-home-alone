import { Tooltip } from "@nothomealone/design-system";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";

/**
 * The hint on an action that needs a connection (docs/live-updates/spec.md › Offline shopping
 * list): offline, the action is disabled by its caller and says why as its tooltip and accessible
 * description. Online, the action shows as it is.
 */
export function NeedsConnection({
  offline,
  children,
}: {
  readonly offline: boolean;
  /** The action: a focusable element, given `aria-describedby` while offline. */
  readonly children: ReactElement;
}) {
  const { t } = useTranslation("shopping-list");
  if (!offline) return children;
  return <Tooltip content={t("offline.needsConnection")}>{children}</Tooltip>;
}
