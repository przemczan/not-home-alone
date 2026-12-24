import type { OutsideCalendar } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Icon,
  IconButton,
  Menu,
  useToast,
  type MenuItem,
} from "@nothomealone/design-system";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useRefreshOutsideCalendar } from "../../api/calendar.ts";
import type { EventViewer } from "./event-rules.ts";
import { failedUpdateOf } from "./outside-calendar-errors.ts";
import { OutsideCalendarMark } from "./outside-calendar-parts.tsx";
import {
  mayManageOutsideCalendars,
  mayRemove,
  mayReplaceLink,
  mayShareOutsideCalendar,
} from "./outside-calendar-rules.ts";
import { useRefusalText } from "./use-refusal-text.ts";
import { useUpdatedWhen } from "./use-updated-when.ts";

/** What of an outside calendar opens over the page. */
export type OutsideCalendarTask = "edit" | "replace-link" | "share" | "remove";

interface RowProps {
  readonly calendar: OutsideCalendar;
  readonly viewer: EventViewer | undefined;
  readonly onOpen: (task: OutsideCalendarTask) => void;
  /** The member asked for a refresh, and the server took it. */
  readonly onRefreshing: () => void;
}

/**
 * An outside calendar in the settings: its mark, name, whose it is and when it was last updated,
 * with why that failed and how many events were skipped, and a menu of what the member may do.
 */
export function OutsideCalendarRow(props: RowProps) {
  const { calendar, viewer, onOpen } = props;
  const { t } = useTranslation("calendar");
  return (
    <li className="flex min-w-0 items-start gap-3 border-t border-solid border-border px-4 py-3.5 first:border-t-0">
      <OutsideCalendarMark colour={calendar.colour} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h3 className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 type-body font-medium text-foreground">
              <span className="min-w-0 wrap-anywhere">{calendar.name}</span>
              {calendar.hidden ? (
                <Badge size="sm" icon={<Icon name="eye-off" size={14} />}>
                  {t("outside.hidden")}
                </Badge>
              ) : null}
            </h3>
            <div className="flex min-w-0 flex-col gap-x-4 type-body-sm text-muted-foreground md:flex-row md:flex-wrap md:justify-between">
              <Whose calendar={calendar} viewer={viewer} />
              <LastUpdated calendar={calendar} />
            </div>
          </div>
          {viewer !== undefined && mayManageOutsideCalendars(viewer) ? (
            <RowMenu {...props} viewer={viewer} />
          ) : null}
        </div>
        {calendar.error === null ? null : (
          // On a phone it starts under the mark, so its text has the row's whole width.
          <div className="max-md:-ms-12">
            <UpdateFailure
              calendar={calendar}
              error={calendar.error}
              viewer={viewer}
              onReplaceLink={() => {
                onOpen("replace-link");
              }}
            />
          </div>
        )}
        {calendar.skippedEvents > 0 ? (
          <p className="m-0 flex items-start gap-2 type-body-sm text-muted-foreground">
            <Icon name="info" size={16} className="mt-0.5 flex-none" />
            <span>
              {t("outside.panel.skipped", { count: calendar.skippedEvents })}.{" "}
              {t("outside.panel.skippedHint")}.
            </span>
          </p>
        ) : null}
      </div>
    </li>
  );
}

function Whose({ calendar, viewer }: Pick<RowProps, "calendar" | "viewer">) {
  const { t } = useTranslation("calendar");
  if (calendar.private) {
    return (
      <span className="flex items-center gap-1.5">
        <Icon name="lock" size={14} className="flex-none" />
        {t("outside.panel.onlyYou")}
      </span>
    );
  }
  return (
    <span className="min-w-0 wrap-anywhere">
      {calendar.owner.memberId === viewer?.memberId
        ? t("outside.panel.sharedByYou")
        : t("outside.panel.sharedBy", { name: calendar.owner.displayName })}
    </span>
  );
}

/** That it is being updated, or when it last was; a failure since then says "Last updated". */
function LastUpdated({ calendar }: Pick<RowProps, "calendar">) {
  const { t } = useTranslation("calendar");
  const updatedWhen = useUpdatedWhen();
  const { error, lastUpdatedAt, refreshing } = calendar;
  if (refreshing) {
    return (
      <span className="flex items-center gap-1.5">
        <Icon
          name="loader-circle"
          size={14}
          className="flex-none animate-spin motion-reduce:animate-none"
        />
        {lastUpdatedAt === null && error === null
          ? t("outside.gettingEvents")
          : t("outside.updating")}
      </span>
    );
  }
  if (lastUpdatedAt === null) return <span>{t("outside.notUpdatedYet")}</span>;
  const when = updatedWhen(lastUpdatedAt);
  return (
    <span>
      {error === null ? t("outside.updated", { when }) : t("outside.lastUpdated", { when })}
    </span>
  );
}

/**
 * Why the last update failed and what mends it: a warning while the events of the last good one
 * still show, an error when there are none. Not announced: every calendar updates by itself, so
 * the section announces only what the member asked for.
 */
function UpdateFailure({
  calendar,
  error,
  viewer,
  onReplaceLink,
}: Pick<RowProps, "calendar" | "viewer"> & {
  readonly error: string;
  readonly onReplaceLink: () => void;
}) {
  const { t } = useTranslation("calendar");
  const { key, mendedBy } = failedUpdateOf(error);
  const needsLink = mendedBy !== "waiting";
  const mayReplace = viewer !== undefined && mayReplaceLink(viewer, calendar);
  const { owner } = calendar;
  // An owner who may not change the calendar any more can't be the one to ask.
  const askOwner = !owner.removed && owner.memberId !== viewer?.memberId;
  const lines = [
    // A member who can't replace the link is told whom to ask instead of to replace it.
    ...(mendedBy === "new-link" && !mayReplace ? [] : [t(`outside.errors.${key}.fix`)]),
    ...(needsLink && !mayReplace
      ? [askOwner ? t("outside.askOwner", { name: owner.displayName }) : t("outside.askParent")]
      : []),
    ...(calendar.lastUpdatedAt === null ? [] : [`${t("outside.panel.oldEventsShow")}.`]),
  ];
  return (
    <Alert
      live={false}
      tone={calendar.lastUpdatedAt === null ? "danger" : "warning"}
      title={t(`outside.errors.${key}.title`)}
      action={
        needsLink && mayReplace ? (
          <Button variant="secondary" onClick={onReplaceLink}>
            {t("outside.panel.replaceLink")}
          </Button>
        ) : undefined
      }
    >
      {lines.map((line) => (
        <span key={line} className="block">
          {line}
        </span>
      ))}
    </Alert>
  );
}

const MENU_WIDTH = 220;

function RowMenu({
  calendar,
  viewer,
  onOpen,
  onRefreshing,
}: RowProps & { readonly viewer: EventViewer }) {
  const { t } = useTranslation("calendar");
  const toast = useToast();
  const refusalText = useRefusalText();
  const refresh = useRefreshOutsideCalendar(calendar.id);
  const trigger = useRef<HTMLButtonElement>(null);

  function opening(task: OutsideCalendarTask) {
    return () => {
      // The menu's item goes with the menu, so what opens gives focus back to the menu's button.
      trigger.current?.focus();
      onOpen(task);
    };
  }

  const items: MenuItem[] = [
    {
      label: t("outside.panel.refresh"),
      icon: <Icon name="refresh-cw" size={14} />,
      disabled: calendar.refreshing || refresh.isPending,
      onSelect: () => {
        refresh.mutate(undefined, {
          onSuccess: onRefreshing,
          onError: (error) => {
            toast.show({ tone: "danger", title: refusalText(error) });
          },
        });
      },
    },
    {
      label: t("outside.panel.edit"),
      icon: <Icon name="pencil" size={14} />,
      onSelect: opening("edit"),
    },
    ...(mayShareOutsideCalendar(viewer, calendar)
      ? [
          {
            label: t("outside.panel.share"),
            icon: <Icon name="share-2" size={14} />,
            onSelect: opening("share"),
          },
        ]
      : []),
    ...(mayReplaceLink(viewer, calendar)
      ? [
          {
            label: t("outside.panel.replaceLink"),
            icon: <Icon name="link" size={14} />,
            onSelect: opening("replace-link"),
          },
        ]
      : []),
    ...(mayRemove(viewer, calendar)
      ? [
          { divider: true },
          {
            label: t("outside.panel.remove"),
            icon: <Icon name="trash-2" size={14} />,
            danger: true,
            onSelect: opening("remove"),
          },
        ]
      : []),
  ];

  return (
    <Menu
      width={MENU_WIDTH}
      // Its 44px box reaches past the 14px-dots into the row's padding, so the row stays as low as its text.
      className="-my-1.5 -mr-2 flex-none"
      trigger={
        <IconButton
          ref={trigger}
          label={t("outside.actionsFor", { name: calendar.name })}
          icon={<Icon name="more-horizontal" />}
        />
      }
      items={items}
    />
  );
}
