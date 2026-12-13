import { Badge, Icon } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useUnreadNotificationCount } from "../api/notifications.ts";
import { RouterIconButtonLink } from "./router-button-link.tsx";

/** Above this many, the badge shows "99+", so it stays the size of the bell. */
const MOST_SHOWN = 99;

/** The header's bell: it opens the member's notifications and shows how many are unread. */
export function NotificationsBell() {
  const { t } = useTranslation("notifications");
  const unread = useUnreadNotificationCount();
  const count = unread.data ?? 0;

  return (
    <RouterIconButtonLink
      to="/notifications"
      label={count === 0 ? t("bell.label") : t("bell.labelWithUnread", { count })}
      icon={
        <span className="relative grid place-items-center">
          <Icon name="bell" size={20} />
          {/* The link's name says the count, so the badge only shows it. */}
          {count === 0 ? null : (
            <span aria-hidden="true" className="absolute -top-3 left-3">
              <Badge tone="accent" size="sm" mono>
                {count > MOST_SHOWN ? `${String(MOST_SHOWN)}+` : count}
              </Badge>
            </span>
          )}
        </span>
      }
    />
  );
}
