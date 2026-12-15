import type { AccountSession } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  Section,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEndSessions, useOwnSessions, type SessionsToEnd } from "../../api/sessions.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useLeaveSignedOut } from "../../shell/use-leave-signed-out.ts";
import { AccountLayout } from "./account-layout.tsx";
import { describeDevice } from "./describe-device.ts";

/** What the member is asked to confirm: one device signed out, or every one. */
type Confirming =
  | { readonly kind: "one"; readonly session: AccountSession; readonly device: string }
  | { readonly kind: "all" };

/**
 * Account › Sessions: every device the member is signed in on, this one first. Signing one out
 * ends it at that device's next request; signing out this one, or everywhere, signs this device
 * out too. Both ask first, as neither can be undone.
 */
export function SessionsPage() {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const sessions = useOwnSessions();
  const endSessions = useEndSessions();
  const leave = useLeaveSignedOut();
  const [confirming, setConfirming] = useState<Confirming>();

  function close() {
    setConfirming(undefined);
  }

  function confirm() {
    if (confirming === undefined) return;
    const toEnd: SessionsToEnd =
      confirming.kind === "all"
        ? { all: true }
        : { sessionId: confirming.session.id, current: confirming.session.current };
    endSessions.mutate(toEnd, {
      onSuccess: (signedOut) => {
        close();
        if (signedOut !== undefined) {
          void leave(signedOut);
          return;
        }
        if (confirming.kind === "one") {
          toast.show({
            tone: "success",
            title: t("sessions.signedOut", { device: confirming.device }),
          });
        }
      },
      // The error shows on the page, once the question is gone.
      onError: close,
    });
  }

  // This device first; the rest as the server gives them.
  const list = (sessions.data?.sessions ?? []).toSorted(
    (a, b) => Number(b.current) - Number(a.current),
  );
  const onlyThisDevice = list.every((session) => session.current);
  const endError =
    endSessions.error === null ? undefined : t(commonErrorKey(endSessions.error), { ns: "common" });

  return (
    <AccountLayout current="sessions" intro={t("sessions.intro")}>
      <Section
        title={
          <>
            {t("sessions.signedInOn")}
            {sessions.isSuccess ? (
              <>
                {" "}
                <span className="ml-1 font-normal text-subtle-foreground">{list.length}</span>
              </>
            ) : null}
          </>
        }
        actions={
          list.length === 0 ? undefined : (
            <Button
              variant="secondary"
              iconLeft={<Icon name="log-out" size={14} />}
              aria-label={t("sessions.signOutEverywhere.action")}
              // A danger outline; its icon alone on a phone, so the title keeps its room.
              className="text-destructive-text max-md:w-control-md max-md:gap-0 max-md:px-0"
              onClick={() => {
                endSessions.reset();
                setConfirming({ kind: "all" });
              }}
            >
              <span className="max-md:sr-only">{t("sessions.signOutEverywhere.action")}</span>
            </Button>
          )
        }
      >
        {endError === undefined ? null : <Alert tone="danger">{endError}</Alert>}
        <Card padding="none">
          {sessions.isError ? (
            <ErrorState
              title={t("sessions.loadFailed")}
              retryLabel={t("states.tryAgain")}
              retrying={sessions.isFetching}
              onRetry={() => {
                void sessions.refetch();
              }}
            />
          ) : !sessions.isSuccess ? (
            <LoadingState label={t("states.loading")} rows={3} slowMessage={t("states.slow")} />
          ) : (
            <>
              {list.length === 0 ? null : (
                <ul className="m-0 flex list-none flex-col p-0">
                  {list.map((session) => (
                    <SessionRow
                      key={session.id}
                      session={session}
                      onSignOut={(device) => {
                        endSessions.reset();
                        setConfirming({ kind: "one", session, device });
                      }}
                    />
                  ))}
                </ul>
              )}
              {onlyThisDevice ? (
                <EmptyState
                  icon="monitor"
                  title={t("sessions.onlyThisDevice")}
                  description={t("sessions.onlyThisDeviceBody")}
                  compact
                  className={list.length === 0 ? "" : "border-t border-solid border-border"}
                />
              ) : null}
            </>
          )}
        </Card>
      </Section>
      <Dialog
        open={confirming !== undefined}
        tone="danger"
        title={
          confirming?.kind === "one"
            ? t("sessions.signOutConfirm.title", { device: confirming.device })
            : t("sessions.signOutEverywhere.title")
        }
        description={
          confirming?.kind === "one"
            ? confirming.session.current
              ? t("sessions.signOutConfirm.bodyThisDevice")
              : t("sessions.signOutConfirm.body")
            : t("sessions.signOutEverywhere.body")
        }
        closeLabel={t("sessions.close")}
        onClose={close}
        actions={
          <>
            <Button variant="secondary" onClick={close}>
              {t("sessions.cancel")}
            </Button>
            <Button variant="danger" loading={endSessions.isPending} onClick={confirm}>
              {confirming?.kind === "one"
                ? t("sessions.signOutConfirm.confirm")
                : t("sessions.signOutEverywhere.confirm")}
            </Button>
          </>
        }
      />
    </AccountLayout>
  );
}

/** Systems that run on phones and tablets, shown with a phone rather than a screen. */
const handheldSystems = new Set(["iOS", "iPadOS", "Android"]);

interface SessionRowProps {
  readonly session: AccountSession;
  /** Asks to sign the device out, by the name the row shows. */
  readonly onSignOut: (device: string) => void;
}

/** One device: its name and badges, when it was last used and from where, and when it ends. */
function SessionRow({ session, onSignOut }: SessionRowProps) {
  const { t, i18n } = useTranslation("accounts");
  const { browser, system } = describeDevice(session.userAgent);
  const app = session.client === "app";
  const device = app ? appName(system, t) : deviceName(browser, system, t);
  const formatDate = shortDate(i18n.language);
  const lastUsed = t("sessions.lastUsed", { when: sinceNow(session.lastUsedAt, i18n.language) });
  return (
    <li className="flex min-h-row min-w-0 items-center gap-3 border-b border-solid border-border px-4 py-3 last:border-b-0 md:px-5">
      <span
        aria-hidden="true"
        className={
          session.current
            ? "grid size-10 flex-none place-items-center rounded-md bg-brand-subtle text-brand-subtle-foreground"
            : "grid size-10 flex-none place-items-center rounded-md bg-muted text-subtle-foreground"
        }
      >
        <Icon
          name={
            app || (system !== undefined && handheldSystems.has(system)) ? "smartphone" : "monitor"
          }
          size={20}
        />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="type-body font-semibold break-words text-foreground">{device}</span>
          {session.current ? <Badge tone="accent">{t("sessions.thisDevice")}</Badge> : null}
          {app ? <Badge>{t("sessions.app")}</Badge> : null}
          {session.sharedDevice ? <Badge tone="info">{t("sessions.sharedDevice")}</Badge> : null}
        </span>
        <span className="type-body-sm break-words text-muted-foreground">
          {session.ip === null ? lastUsed : `${lastUsed} · ${session.ip}`}
        </span>
        <span className="type-body-sm text-muted-foreground">
          {`${t("sessions.signedIn", { date: formatDate(session.signedInAt) })} · ${t(
            "sessions.endsIfUnused",
            { date: formatDate(session.endsAt) },
          )}`}
        </span>
      </div>
      <Button
        variant="secondary"
        iconLeft={<Icon name="log-out" size={14} />}
        aria-label={t("sessions.signOutOf", { device })}
        // Its icon alone on a phone, so the device's name keeps its room.
        className="flex-none max-md:w-control-md max-md:gap-0 max-md:px-0"
        onClick={() => {
          onSignOut(device);
        }}
      >
        <span className="max-md:sr-only">{t("sessions.signOut")}</span>
      </Button>
    </li>
  );
}

/** The device as "Firefox on Windows", or whichever of the two the user agent names. */
function deviceName(
  browser: string | undefined,
  system: string | undefined,
  t: TFunction<"accounts">,
): string {
  if (browser !== undefined && system !== undefined) {
    return t("sessions.device.browserOnSystem", { browser, system });
  }
  return browser ?? system ?? t("sessions.device.unknown");
}

/** The native app as "NotHomeAlone app on Android", or without the system when the app doesn't say. */
function appName(system: string | undefined, t: TFunction<"accounts">): string {
  return system === undefined
    ? t("sessions.device.app")
    : t("sessions.device.appOnSystem", { system });
}

/** A date as "2 Dec", with the year when it isn't this one. */
function shortDate(language: string): (iso: string) => string {
  const thisYear = new Date().getFullYear();
  const sameYear = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const otherYear = new Intl.DateTimeFormat(language, { dateStyle: "medium" });
  return (iso) => {
    const date = new Date(iso);
    return (date.getFullYear() === thisYear ? sameYear : otherYear).format(date);
  };
}

/** How long ago a moment was, as "now", "40 minutes ago" or "yesterday". */
function sinceNow(iso: string, language: string): string {
  const format = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (minutes > -1) return format.format(0, "second");
  if (minutes > -60) return format.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours > -24) return format.format(hours, "hour");
  return format.format(Math.round(hours / 24), "day");
}
