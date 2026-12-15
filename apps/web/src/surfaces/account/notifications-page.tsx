import { problemTypes } from "@nothomealone/contracts";
import { Alert, PageHeader, PageLayout, Switch } from "@nothomealone/design-system";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { ApiProblem, ServerUnreachable } from "../../api/client.ts";
import { useWebPush, webPushQueryKey } from "../../api/web-push.ts";
import { SectionGroup } from "../../shell/action-section.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import {
  PushPermissionNotGranted,
  pushRegistration,
  pushSupport,
  turnOff,
  turnOn,
  type PushSupport,
} from "../../shell/push-device.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { NotificationSettingsSections } from "./notification-settings-sections.tsx";

/**
 * Account › Notifications: how the member is told about what needs their attention. One section
 * each; push on this device first (docs/notifications/decisions/0005-web-push.md), then quiet hours
 * and the notification types, which belong to the member on every device.
 */
export function NotificationSettingsPage({
  surfaces,
}: {
  readonly surfaces: readonly WebSurface[];
}) {
  const { t } = useTranslation("notifications");
  return (
    <PageLayout width="narrow">
      <PageHeader title={t("settings.title")} description={t("settings.intro")} />
      <PushSection />
      <NotificationSettingsSections surfaces={surfaces} />
    </PageLayout>
  );
}

/** The service worker's registration, which push needs; null without one, as in development. */
function usePushRegistration(wanted: boolean) {
  return useQuery({
    // Not under the web-push key, so turning push on or off doesn't look for the worker again.
    queryKey: ["push-registration"],
    queryFn: async () => (await pushRegistration()) ?? null,
    enabled: wanted,
    staleTime: Infinity,
    retry: false,
  });
}

interface TurnPushOn {
  readonly registration: ServiceWorkerRegistration;
  readonly publicKey: string;
  /** The member's answer, asked within the click: a browser asks only there. */
  readonly permission: Promise<NotificationPermission>;
}

/** Turns push on or off for this device, then reads the server's state again. */
function useSwitchPush() {
  const queryClient = useQueryClient();
  const onSettled = async () => {
    await queryClient.invalidateQueries({ queryKey: webPushQueryKey });
  };
  const turnPushOn = useMutation({
    mutationFn: ({ registration, publicKey, permission }: TurnPushOn) =>
      turnOn(registration, publicKey, permission),
    onSettled,
  });
  const turnPushOff = useMutation({
    mutationFn: (registration: ServiceWorkerRegistration) => turnOff(registration),
    onSettled,
  });
  return { turnPushOn, turnPushOff };
}

/** Why push can't be turned on here, as the switch's description; undefined when it can. */
function unavailableHint(
  support: PushSupport,
  sharedDevice: boolean,
  hasWorker: boolean,
  t: TFunction<"notifications">,
): string | undefined {
  if (sharedDevice) return t("settings.push.sharedDevice");
  switch (support) {
    case "unsupported":
      return t("settings.push.unsupported");
    case "ios-needs-install":
      return t("settings.push.iosNeedsInstall");
    case "denied":
      return t("settings.push.blocked");
    default:
      return hasWorker ? undefined : t("settings.push.unsupported");
  }
}

/** The words for turning push on or off that failed. */
function switchError(error: Error | null, t: TFunction<"notifications">): string | undefined {
  if (error === null) return undefined;
  // Blocked outright, the switch's description says how to allow notifications again.
  if (error instanceof PushPermissionNotGranted) {
    return pushSupport() === "denied" ? undefined : t("settings.push.notAllowed");
  }
  switch (problemTypeOf(error)) {
    case problemTypes.pushServiceNotAllowed:
      return t("settings.push.serviceNotAllowed");
    case problemTypes.pushNotOnSharedDevice:
      return t("settings.push.sharedDevice");
    default:
      break;
  }
  if (error instanceof ApiProblem || error instanceof ServerUnreachable) {
    return t(commonErrorKey(error), { ns: "common" });
  }
  // The browser's own: its push service refused or couldn't be reached.
  return t("settings.push.browserFailed");
}

/** Push on this device: a switch, and why it can't be turned on where it can't. */
function PushSection() {
  const { t } = useTranslation("notifications");
  const webPush = useWebPush();
  const { turnPushOn, turnPushOff } = useSwitchPush();
  // Read on every render: allowing or blocking notifications changes it, and nothing tells the page.
  const support = pushSupport();
  const browserAllows = support === "prompt" || support === "granted";
  const registration = usePushRegistration(browserAllows);

  const sharedDevice = webPush.data?.sharedDevice === true;
  const hint =
    webPush.isSuccess && (!browserAllows || registration.isFetched)
      ? unavailableHint(support, sharedDevice, registration.data != null, t)
      : undefined;
  const worker = registration.data ?? undefined;
  const publicKey = webPush.data?.vapidPublicKey;
  const usable = hint === undefined && worker !== undefined && publicKey !== undefined;
  const on = usable && webPush.data?.subscription != null;
  const pending = turnPushOn.isPending || turnPushOff.isPending;
  const error = switchError(turnPushOn.error ?? turnPushOff.error, t);

  function change(checked: boolean) {
    if (hint !== undefined || worker === undefined || publicKey === undefined) return;
    turnPushOn.reset();
    turnPushOff.reset();
    if (checked) {
      turnPushOn.mutate({
        registration: worker,
        publicKey,
        // Asked here, within the click: a browser asks only there.
        permission: Notification.requestPermission(),
      });
    } else {
      turnPushOff.mutate(worker);
    }
  }

  return (
    <SectionGroup
      title={t("settings.push.title")}
      after={
        <>
          {webPush.isError ? <Alert tone="danger">{t("settings.push.loadFailed")}</Alert> : null}
          {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
        </>
      }
    >
      <div className="flex min-h-row min-w-0 items-center px-4 py-1">
        <Switch
          label={<span className="break-words">{t("settings.push.label")}</span>}
          description={hint ?? t(on ? "settings.push.on" : "settings.push.off")}
          checked={on}
          disabled={!usable || pending}
          onChange={change}
          className="min-w-0"
        />
      </div>
    </SectionGroup>
  );
}
