import type { Notification } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  PageLayout,
  cn,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useId, useState, type MouseEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  notificationsOf,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from "../../api/notifications.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useFormatRecent } from "../../shell/format-moment.ts";
import { isPlainClick } from "../../shell/plain-click.ts";
import { safeNextPath } from "../../shell/safe-path.ts";

/**
 * The member's notifications, newest first, in one list card. A notification about something is
 * a link to it, which marks it read on the way; "Mark all as read" marks read every one up to the
 * newest shown.
 */
export function NotificationsPage() {
  const { t } = useTranslation("notifications");
  const headingId = useId();
  const navigate = useNavigate();
  const notifications = useNotifications();
  const unreadCount = useUnreadNotificationCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  // Read once: "today" and "yesterday" stay as the page first showed them.
  const [now] = useState(() => new Date());
  const formatRecent = useFormatRecent(now);

  const list = notificationsOf(notifications.data);
  const newest = list[0];
  const more = notifications.hasNextPage || notifications.isFetchNextPageError;
  const anyUnread = (unreadCount.data ?? 0) > 0 || list.some((shown) => shown.readAt === null);

  function open(notification: Notification, path: string, event: MouseEvent) {
    if (notification.readAt === null) markRead.mutate(notification.id);
    // A click that opens a new tab goes there as a plain link does.
    if (!isPlainClick(event)) return;
    event.preventDefault();
    void navigate({ href: path });
  }

  return (
    <PageLayout width="narrow">
      <PageHeader
        title={<span id={headingId}>{t("page.title")}</span>}
        actions={
          newest === undefined || !anyUnread ? undefined : (
            <Button
              variant="secondary"
              iconLeft={<Icon name="check-check" size={14} />}
              aria-label={t("page.markAllRead")}
              // Its icon alone on a phone, so the title keeps its room.
              className="max-md:w-control-md max-md:gap-0 max-md:px-0"
              loading={markAllRead.isPending}
              onClick={() => {
                markAllRead.mutate(newest.createdAt);
              }}
            >
              <span className="max-md:sr-only">{t("page.markAllRead")}</span>
            </Button>
          )
        }
      />
      {markRead.isError ? <Alert tone="danger">{t("page.markReadFailed")}</Alert> : null}
      {markAllRead.isError ? (
        <Alert tone="danger">{t(commonErrorKey(markAllRead.error), { ns: "common" })}</Alert>
      ) : null}
      <Card padding="none">
        {notifications.isError && notifications.data === undefined ? (
          <ErrorState
            title={t("page.loadFailed")}
            retryLabel={t("page.tryAgain")}
            retrying={notifications.isFetching}
            onRetry={() => {
              void notifications.refetch();
            }}
          />
        ) : !notifications.isSuccess ? (
          <LoadingState label={t("page.loading")} rows={4} slowMessage={t("page.slow")} />
        ) : list.length === 0 ? (
          <EmptyState icon="bell" title={t("page.empty")} description={t("page.emptyBody")} />
        ) : (
          <>
            {/* Rounded itself, so a row's hover fill keeps the card's corners. */}
            <ul
              aria-labelledby={headingId}
              className={cn(
                "m-0 flex list-none flex-col overflow-hidden rounded-t-lg p-0",
                more ? undefined : "rounded-b-lg",
              )}
            >
              {list.map((notification) => (
                <li
                  key={notification.id}
                  className="border-t border-solid border-border first:border-t-0"
                >
                  <NotificationRow
                    notification={notification}
                    time={formatRecent(notification.createdAt)}
                    onOpen={(path, event) => {
                      open(notification, path, event);
                    }}
                  />
                </li>
              ))}
            </ul>
            {more ? (
              <div className="flex min-w-0 flex-col items-center gap-3 border-t border-solid border-border px-4 py-3">
                {notifications.isFetchNextPageError ? (
                  <Alert tone="danger" className="self-stretch">
                    {t("page.loadMoreFailed")}
                  </Alert>
                ) : null}
                {notifications.hasNextPage ? (
                  <Button
                    variant="ghost"
                    loading={notifications.isFetchingNextPage}
                    onClick={() => {
                      void notifications.fetchNextPage();
                    }}
                  >
                    {t("page.loadMore")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </Card>
    </PageLayout>
  );
}

interface NotificationRowProps {
  readonly notification: Notification;
  /** When it came, as the list shows it. */
  readonly time: string;
  /** Opens what it is about, at the path it links to. */
  readonly onOpen: (path: string, event: MouseEvent) => void;
}

/**
 * One notification, in the reader's language: its title and body are translation keys of its
 * namespace, filled with its params. One about something is a link to it; one with nothing to
 * open is plain text, with no hover and no pointer.
 */
function NotificationRow({ notification, time, onOpen }: NotificationRowProps) {
  const { t } = useTranslation("notifications");
  const unread = notification.readAt === null;
  // The namespace goes after the params, so a param never picks another one.
  const { namespace, params } = notification;

  const content: ReactNode = (
    <>
      <span aria-hidden="true" className="grid w-2 flex-none place-items-center pt-2">
        {unread ? <span className="size-2 rounded-full bg-indicator" /> : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* type-body sets the font shorthand, so the weight goes on the text inside it. */}
        <span className="type-body wrap-anywhere text-foreground">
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
          {time}
        </time>
      </span>
    </>
  );

  const rowClass = "flex min-h-row w-full min-w-0 items-start gap-3 px-4 py-3 md:px-5";
  if (notification.link === null) return <div className={rowClass}>{content}</div>;
  const path = safeNextPath(notification.link);
  return (
    <a
      href={path}
      onClick={(event) => {
        onOpen(path, event);
      }}
      className={`${rowClass} cursor-pointer no-underline hover:bg-accent focus-ring-inset`}
    >
      {content}
      <Icon
        name="chevron-right"
        size={16}
        className="flex-none self-center text-subtle-foreground"
      />
    </a>
  );
}
