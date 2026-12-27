import { reminderGroups, type Reminder, type ReminderGroup } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageLayout,
  Section,
  useToast,
} from "@nothomealone/design-system";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useDeleteLocationReminders,
  useLocationPlaces,
  useLocationReminders,
  useRestoreLocationReminders,
} from "../../api/location.ts";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useFormatRecent } from "../../shell/format-moment.ts";
import { useModuleLinkLabel } from "../../shell/module-link.tsx";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { useOnline } from "../../shell/use-online.ts";
import { LocationHeader } from "./location-header.tsx";
import { useLocationPeople } from "./location-people.ts";
import { newPlacePath, reminderHref, remindersPath } from "./paths.ts";
import { PlaceGlyph } from "./place-icons.tsx";
import { useCanEditLocation } from "./places.ts";
import { ReminderDialog } from "./reminder-dialog.tsx";
import { reminderPlaceIcon, useReminderWords, type ReminderContext } from "./reminder-words.ts";
import { MemberAvatar } from "./sharing-dialogs.tsx";
import { useClock } from "./use-clock.ts";

/** How many reminders a group shows before the rest are folded away. */
const GROUP_SHOWN = 5;

/** The linked item's title, or its module's name when the reminder's text already is the title. */
function LinkBadge({
  link,
  text,
}: {
  readonly link: NonNullable<Reminder["link"]>;
  readonly text: string;
}) {
  const { t } = useTranslation();
  const label = useModuleLinkLabel(link);
  return (
    <Badge icon={<Icon name="link" size={14} />} className="max-w-48 min-w-0 shrink">
      <span className="truncate">
        {label === text ? t(`${link.module}:name`, { defaultValue: link.module }) : label}
      </span>
    </Badge>
  );
}

/** A reminder's row: its text, when it comes, why it can't work, its linked item and how often. */
function ReminderRow({
  reminder,
  context,
}: {
  readonly reminder: Reminder;
  readonly context: ReminderContext;
}) {
  const { t } = useTranslation("location");
  const words = useReminderWords(context);
  const formatRecent = useFormatRecent(useClock());
  const person = context.members.find((member) => member.id === reminder.memberId);
  const notWorking = words.notWorking(reminder);

  function trailing(): string | undefined {
    if (reminder.group === "not-working") return undefined;
    const last = reminder.lastCameAt === null ? undefined : formatRecent(reminder.lastCameAt);
    if (reminder.group === "came") return last;
    if (reminder.repeat === "once") return t("reminders.repeats.once");
    return last === undefined
      ? t("reminders.repeats.every-time")
      : t("reminders.repeats.everyTimeLast", { when: last });
  }
  const often = trailing();

  return (
    <li className="border-0 border-t border-solid border-border first:border-t-0">
      <Link
        to={remindersPath}
        href={reminderHref(reminder.id)}
        className="flex items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-muted focus-visible:bg-muted"
      >
        {person === undefined || person.id === context.me ? (
          <span className="flex size-10 flex-none items-center justify-center rounded-full bg-info-subtle text-info-foreground">
            <PlaceGlyph icon={reminderPlaceIcon(reminder.place, context.places)} size={20} />
          </span>
        ) : (
          <span className="flex size-10 flex-none items-center justify-center">
            <MemberAvatar member={person} size="md" />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-1 md:flex-row md:items-center md:gap-3">
          <span className="min-w-0 flex-1">
            <span className="block font-semibold wrap-anywhere">{reminder.text}</span>
            <span className="block type-body-sm text-muted-foreground wrap-anywhere">
              {words.when(reminder)}
            </span>
            {notWorking === undefined ? null : (
              <span className="block type-body-sm text-warning-foreground">{notWorking.title}</span>
            )}
          </span>
          {reminder.link === null && often === undefined ? null : (
            <span className="flex min-w-0 flex-none flex-wrap items-center gap-x-3 gap-y-1">
              {reminder.link === null ? null : (
                <LinkBadge link={reminder.link} text={reminder.text} />
              )}
              {often === undefined ? null : (
                <span className="type-body-sm text-muted-foreground">{often}</span>
              )}
            </span>
          )}
        </span>
        <Icon name="chevron-right" size={20} className="flex-none text-subtle-foreground" />
      </Link>
    </li>
  );
}

/** One of the list's groups, folded after its first few. */
function ReminderGroupSection({
  group,
  reminders,
  context,
  actions,
}: {
  readonly group: ReminderGroup;
  readonly reminders: readonly Reminder[];
  readonly context: ReminderContext;
  readonly actions?: ReactNode;
}) {
  const { t } = useTranslation("location");
  const [unfolded, setUnfolded] = useState(false);
  const shown = unfolded ? reminders : reminders.slice(0, GROUP_SHOWN);
  const more = reminders.length - shown.length;
  return (
    <Section
      title={t(`reminders.groups.${group}`)}
      actions={
        <>
          {actions}
          <Badge>{reminders.length}</Badge>
        </>
      }
    >
      <Card padding="none">
        <ul aria-label={t(`reminders.groups.${group}`)} className="m-0 list-none p-0">
          {shown.map((reminder) => (
            <ReminderRow key={reminder.id} reminder={reminder} context={context} />
          ))}
        </ul>
        {more > 0 ? (
          <div className="border-0 border-t border-solid border-border p-2">
            <Button
              variant="ghost"
              fullWidth
              iconLeft={<Icon name="chevron-down" size={16} />}
              onClick={() => {
                setUnfolded(true);
              }}
            >
              {t("reminders.showMore", { count: more })}
            </Button>
          </div>
        ) : null}
      </Card>
    </Section>
  );
}

/** Deletes or clears reminders at once, with an Undo that brings back every one of them. */
function useRemoveReminders() {
  const { t } = useTranslation("location");
  const toast = useToast();
  const remove = useDeleteLocationReminders();
  const restore = useRestoreLocationReminders();
  const showError = (error: unknown) => {
    toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
  };
  const showRemoved = (ids: readonly string[], title: string) => {
    const id = toast.show({
      tone: "success",
      title,
      action: (
        <Button
          variant="ghost"
          onClick={() => {
            toast.dismiss(id);
            restore.mutateAsync(ids).catch(showError);
          }}
        >
          {t("reminders.undo")}
        </Button>
      ),
    });
  };
  return (ids: readonly string[], title: string) => {
    remove.mutateAsync(ids).then(() => showRemoved(ids, title), showError);
  };
}

/**
 * The Reminders tab (docs/location/reminders.md): the member's own reminders at a place in their
 * three groups, a new one, and the one its address names open over the list, as its notification
 * opens it. Why one can't work is the server's to say; the page only words it.
 */
export function RemindersPage() {
  const { t } = useTranslation("location");
  const navigate = useNavigate();
  const online = useOnline();
  const canEdit = useCanEditLocation();
  const session = useSession();
  const reminders = useLocationReminders();
  const places = useLocationPlaces();
  const members = useMembers();
  const { people, error: peopleError } = useLocationPeople();
  const removeReminders = useRemoveReminders();
  const asOf = useFormatRecent(useClock());
  const { reminderId }: { readonly reminderId?: string } = useParams({ strict: false });
  const [adding, setAdding] = useState(false);

  const me = session.data?.signedIn === true ? session.data.member.id : undefined;
  const list = reminders.data?.reminders;
  const open = list?.find((reminder) => reminder.id === reminderId);
  const nobodyShares =
    people !== undefined && people.sharing.length === 0 && people.notOnMap.length === 0;

  const closeReminder = () => {
    void navigate({ to: remindersPath });
  };

  const newButton = (
    <Button
      iconLeft={<Icon name={online ? "plus" : "wifi-off"} size={16} />}
      disabled={!online}
      onClick={() => {
        setAdding(true);
      }}
    >
      {t(online ? "reminders.new" : "reminders.newOnline")}
    </Button>
  );

  let content: ReactNode;
  // Where the empty state holds the way on, or there is none, the header has no button of its own.
  let headerButton = true;
  if (
    list !== undefined &&
    places.data !== undefined &&
    members.data !== undefined &&
    me !== undefined
  ) {
    const context: ReminderContext = {
      me,
      places: places.data.places,
      members: members.data.members,
    };
    if (list.length > 0) {
      content = reminderGroups.map((group) => {
        const inGroup = list.filter((reminder) => reminder.group === group);
        if (inGroup.length === 0) return null;
        return (
          <ReminderGroupSection
            key={group}
            group={group}
            reminders={inGroup}
            context={context}
            actions={
              group === "came" ? (
                <Button
                  variant="ghost"
                  disabled={!online}
                  onClick={() => {
                    removeReminders(
                      inGroup.map((reminder) => reminder.id),
                      t("reminders.cleared", { count: inGroup.length }),
                    );
                  }}
                >
                  {t("reminders.clear")}
                </Button>
              ) : undefined
            }
          />
        );
      });
    } else if (context.places.length === 0) {
      headerButton = false;
      content = (
        <EmptyState
          icon="map-pin"
          title={t("reminders.noPlaces.title")}
          description={t("reminders.noPlaces.body")}
          action={
            canEdit ? (
              <RouterButtonLink to={newPlacePath} iconLeft={<Icon name="plus" size={16} />}>
                {t("reminders.noPlaces.add")}
              </RouterButtonLink>
            ) : undefined
          }
        />
      );
    } else if (!canEdit && people === undefined && peopleError === null) {
      headerButton = false;
      content = <LoadingState label={t("reminders.loading")} />;
    } else if (!canEdit && nobodyShares) {
      headerButton = false;
      content = (
        <EmptyState
          icon="bell-plus"
          title={t("reminders.nobody.title")}
          description={t("reminders.nobody.body")}
        />
      );
    } else {
      headerButton = false;
      content = (
        <EmptyState
          icon="bell-plus"
          title={t("reminders.empty.title")}
          description={t("reminders.empty.body")}
          action={newButton}
        />
      );
    }
  } else if (reminders.isError || places.isError || members.isError) {
    content = (
      <ErrorState
        title={t("reminders.loadFailed")}
        description={t("reminders.loadFailedBody")}
        retryLabel={t("reminders.retry")}
        retrying={reminders.isFetching || places.isFetching || members.isFetching}
        onRetry={() => {
          void reminders.refetch();
          void places.refetch();
          void members.refetch();
        }}
      />
    );
  } else {
    content = <LoadingState label={t("reminders.loading")} />;
  }

  return (
    <PageLayout>
      <LocationHeader current="reminders" actions={headerButton ? newButton : undefined} />
      {!online && list !== undefined ? (
        <Alert tone="info" live title={t("reminders.offline.title")}>
          {t("reminders.offline.body", {
            time: asOf(new Date(reminders.dataUpdatedAt).toISOString()),
          })}
        </Alert>
      ) : null}
      {reminderId !== undefined && list !== undefined && open === undefined ? (
        <Alert
          tone="info"
          title={t("reminders.gone.title")}
          onClose={closeReminder}
          closeLabel={t("reminders.form.close")}
        >
          {t("reminders.gone.body")}
        </Alert>
      ) : null}
      {list?.some((reminder) => reminder.notWorking?.reason === "waiting-for-phone") === true ? (
        <Alert tone="info" title={t("reminders.waiting.title")}>
          {t("reminders.waiting.body")}
        </Alert>
      ) : null}
      {content}
      {adding ? (
        <ReminderDialog
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
      {open === undefined ? null : (
        <ReminderDialog
          key={open.id}
          reminder={open}
          onDelete={() => {
            closeReminder();
            removeReminders([open.id], t("reminders.deleted", { text: open.text }));
          }}
          onClose={closeReminder}
        />
      )}
    </PageLayout>
  );
}
