import { useTranslation } from "react-i18next";
import { Switch, useToast } from "@nothomealone/design-system";
import { useLocationReminders, useSetOwnLocationForReminders } from "../../api/location.ts";
import { useSession } from "../../api/session.ts";
import { useOnline } from "../../shell/use-online.ts";
import { sharingErrorText } from "./sharing-dialogs.tsx";

/** The switch "Use my location for my own reminders", as the Sharing page needs it. */
export interface OwnLocation {
  readonly on: boolean;
  /** Whether the member can switch it here: never on a shared device, for one. */
  readonly maySwitch: boolean;
  /**
   * The reminders about the member their phone still sends for while they don't share: none while
   * the switch is off.
   */
  readonly sendsFor: number;
}

/** The switch as the server says it, or undefined while the member's reminders aren't loaded. */
export function useOwnLocation(): OwnLocation | undefined {
  const session = useSession();
  const reminders = useLocationReminders();
  if (session.data?.signedIn !== true || reminders.data === undefined) return undefined;
  const { ownLocation } = reminders.data;
  const me = session.data.member.id;
  return {
    on: ownLocation.on,
    maySwitch: ownLocation.blockedBy === null,
    sendsFor: ownLocation.on
      ? reminders.data.reminders.filter(
          (reminder) => reminder.memberId === me && reminder.group === "set",
        ).length
      : 0,
  };
}

/** "Use my location for my own reminders", saved as it is switched. */
export function OwnLocationSwitch({
  ownLocation,
  description,
}: {
  readonly ownLocation: OwnLocation;
  readonly description: string;
}) {
  const { t } = useTranslation("location");
  const toast = useToast();
  const online = useOnline();
  const set = useSetOwnLocationForReminders();
  return (
    <Switch
      label={t("reminders.ownLocation.label")}
      description={description}
      checked={ownLocation.on}
      disabled={set.isPending || !online}
      onChange={(on) => {
        set.mutate(on, {
          onError: (error) => {
            toast.show({ tone: "danger", title: sharingErrorText(error, t) });
          },
        });
      }}
    />
  );
}

/**
 * What pausing leaves as it is: that the phone still sends for the member's own reminders, with the
 * switch where they can switch it. A shared device says it without the switch.
 */
export function PauseOwnLocation({ ownLocation }: { readonly ownLocation: OwnLocation }) {
  const { t } = useTranslation("location");
  const { maySwitch, sendsFor } = ownLocation;
  const stillSends =
    sendsFor > 0 ? t("reminders.ownLocation.pauseStillSends", { count: sendsFor }) : undefined;
  if (maySwitch) {
    return (
      <OwnLocationSwitch
        ownLocation={ownLocation}
        description={stillSends ?? t("reminders.ownLocation.description")}
      />
    );
  }
  return stillSends === undefined ? null : (
    <p className="m-0 type-body-sm text-muted-foreground">{stillSends}</p>
  );
}
