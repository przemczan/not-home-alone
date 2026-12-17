import { Tooltip } from "@nothomealone/design-system";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useOnline } from "../../shell/use-online.ts";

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

/**
 * A menu item's name that says, offline, that the action needs a connection: a menu item has no
 * description of its own, so the hint goes in its name.
 */
export function useConnectionLabel(): (text: string) => ReactNode {
  const { t } = useTranslation("shopping-list");
  const online = useOnline();
  return (text) =>
    online ? (
      text
    ) : (
      <span className="flex flex-col">
        <span>{text}</span>{" "}
        <span className="type-caption text-subtle-foreground">{t("offline.needsConnection")}</span>
      </span>
    );
}
