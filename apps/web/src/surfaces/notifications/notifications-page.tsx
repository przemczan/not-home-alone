import type { Notification } from "@nothomealone/contracts";
import { Alert, Button, Card, EmptyState, Icon, PageHeader, cn } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import {
  notificationsOf,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from "../../api/notifications.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { safeNextPath } from "../../shell/safe-path.ts";

/**
 * The member's notifications, newest first. Choosing one marks it read and opens what it is about;
 * "Mark all as read" marks read every one up to the newest shown.
 */
export function NotificationsPage() {
  const { t } = useTranslation("notifications");
  const headingId = useId();
  const navigate = useNavigate();
  const notifications = useNotifications();
  const unreadCount = useUnreadNotificationCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const list = notificationsOf(notifications.data);
  const newest = list[0];
  const anyUnread = (unreadCount.data ?? 0) > 0 || list.some((shown) => shown.readAt === null);

  function choose(notification: Notification) {
    if (notification.readAt === null) markRead.mutate(notification.id);
    if (notification.link !== null) void navigate({ href: safeNextPath(notification.link) });
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title={<span id={headingId}>{t("page.title")}</span>}
        actions={
          newest === undefined || !anyUnread ? undefined : (
            <Button
              variant="secondary"
              loading={markAllRead.isPending}
              onClick={() => {
                markAllRead.mutate(newest.createdAt);
              }}
            >
              {t("page.markAllRead")}
            </Button>
          )
        }
      />
      {notifications.isError && notifications.data === undefined ? (
        <Alert tone="danger">{t("page.loadFailed")}</Alert>
      ) : null}
      {markRead.isError ? <Alert tone="danger">{t("page.markReadFailed")}</Alert> : null}
      {markAllRead.isError ? (
        <Alert tone="danger">{t(commonErrorKey(markAllRead.error), { ns: "common" })}</Alert>
      ) : null}
      {notifications.isSuccess && list.length === 0 ? (
        <Card padding="none">
          <EmptyState icon="bell" title={t("page.empty")} compact />
        </Card>
      ) : null}
      {list.length === 0 ? null : (
        <Card padding="none">
          <ul aria-labelledby={headingId} className="m-0 flex list-none flex-col p-0">
            {list.map((notification) => (
              <li
                key={notification.id}
                className="border-t border-solid border-border first:border-t-0"
              >
                <NotificationRow
                  notification={notification}
                  onChoose={() => {
                    choose(notification);
                  }}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {notifications.isFetchNextPageError ? (
        <Alert tone="danger">{t("page.loadFailed")}</Alert>
      ) : null}
      {notifications.hasNextPage ? (
        <div>
          <Button
            variant="secondary"
            disabled={notifications.isFetchingNextPage}
            onClick={() => {
              void notifications.fetchNextPage();
            }}
          >
            {t("page.loadMore")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

interface NotificationRowProps {
  readonly notification: Notification;
  readonly onChoose: () => void;
}

/**
 * One notification, in the reader's language: its title and body are translation keys of its
 * namespace, filled with its params. The whole row is the button that marks it read and opens it.
 */
function NotificationRow({ notification, onChoose }: NotificationRowProps) {
  const { t, i18n } = useTranslation("notifications");
  const unread = notification.readAt === null;
  // The namespace goes after the params, so a param never picks another one.
  const { namespace, params } = notification;
  const moment = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  // A read notification with nowhere to go has nothing to do, so it isn't a button.
  const actionable = unread || notification.link !== null;

  const content = (
    <>
      <span aria-hidden="true" className="grid w-2 flex-none place-items-center pt-2">
        {unread ? <span className="size-2 rounded-full bg-indicator" /> : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* type-body sets the font shorthand, so the weight goes on the text inside it. */}
        <span className="type-body wrap-anywhere">
          {unread ? <span className="sr-only">{`${t("page.unread")}: `}</span> : null}
          <span className={unread ? "font-semibold" : undefined}>
            {t(notification.titleKey, { ...params, ns: namespace })}
          </span>
        </span>
        {notification.bodyKey === null ? null : (
          <span className="type-body-sm text-muted-foreground wrap-anywhere">
            {t(notification.bodyKey, { ...params, ns: namespace })}
          </span>
        )}
        <time dateTime={notification.createdAt} className="type-body-sm text-subtle-foreground">
          {moment.format(new Date(notification.createdAt))}
        </time>
      </span>
      {notification.link === null ? null : (
        <Icon
          name="chevron-right"
          size={16}
          className="flex-none self-center text-subtle-foreground"
        />
      )}
    </>
  );

  const rowClass = "flex min-h-row w-full items-start gap-3 px-4 py-2.5 text-left text-foreground";
  if (!actionable) return <div className={rowClass}>{content}</div>;
  return (
    <button
      type="button"
      onClick={onChoose}
      className={cn(
        rowClass,
        "cursor-pointer border-0 bg-transparent hover:bg-accent focus-visible:shadow-focus",
      )}
    >
      {content}
    </button>
  );
}
