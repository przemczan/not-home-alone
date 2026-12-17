import { Alert } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { dismissDroppedChanges, useDroppedChanges } from "../../api/offline/dropped.ts";

/**
 * The member's offline changes the server didn't apply (docs/live-updates/spec.md › Offline
 * shopping list): how many, and the items they were for, each named once, until they dismiss it.
 * One line: what doesn't fit is cut, and the whole text is its tooltip.
 */
export function DroppedChangesNotice() {
  const { t, i18n } = useTranslation("shopping-list");
  const dropped = useDroppedChanges();
  if (dropped.length === 0) return null;
  const names = new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(
    new Set(dropped.map((change) => change.itemName)),
  );
  const message = t("dropped.message", { count: dropped.length, names });
  return (
    <Alert
      tone="warning"
      closeLabel={t("dropped.dismiss")}
      onClose={() => {
        void dismissDroppedChanges();
      }}
    >
      <span className="block truncate" title={message}>
        {message}
      </span>
    </Alert>
  );
}
