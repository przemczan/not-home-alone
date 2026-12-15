import type { AccountSession } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  DescriptionList,
  Dialog,
  EmptyState,
  PageHeader,
  PageLayout,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEndSessions, useOwnSessions, type SessionsToEnd } from "../../api/sessions.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { useLeaveSignedOut } from "../../shell/use-leave-signed-out.ts";
import { describeDevice } from "./describe-device.ts";

/**
 * Account › Sessions: every device the member is signed in on. Ending one signs that device out
 * at its next request; ending this one, or all of them, signs this device out too.
 */
export function SessionsPage() {
  const { t } = useTranslation("accounts");
  const sessions = useOwnSessions();
  const endSessions = useEndSessions();
  const leave = useLeaveSignedOut();
  const [confirmingEndAll, setConfirmingEndAll] = useState(false);

  function end(toEnd: SessionsToEnd) {
    endSessions.mutate(toEnd, {
      onSuccess: (signedOut) => {
        setConfirmingEndAll(false);
        if (signedOut !== undefined) void leave(signedOut);
      },
    });
  }

  const list = sessions.data?.sessions ?? [];
  const endError =
    endSessions.error === null ? undefined : t(commonErrorKey(endSessions.error), { ns: "common" });

  return (
    <PageLayout width="narrow">
      <PageHeader
        title={t("sessions.title")}
        description={t("sessions.intro")}
        actions={
          list.length === 0 ? undefined : (
            <Button
              variant="danger"
              onClick={() => {
                setConfirmingEndAll(true);
              }}
            >
              {t("sessions.endAll.action")}
            </Button>
          )
        }
      />
      {sessions.isError ? <Alert tone="danger">{t("sessions.loadFailed")}</Alert> : null}
      {endError === undefined ? null : <Alert tone="danger">{endError}</Alert>}
      {sessions.isSuccess && list.length === 0 ? (
        <EmptyState icon="monitor" title={t("sessions.empty")} />
      ) : null}
      {list.length === 0 ? null : (
        <ul className="m-0 flex list-none flex-col gap-4 p-0">
          {list.map((session) => (
            <li key={session.id}>
              <SessionCard
                session={session}
                ending={endSessions.isPending && isEnding(endSessions.variables, session.id)}
                disabled={endSessions.isPending}
                onEnd={() => {
                  end({ sessionId: session.id, current: session.current });
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={confirmingEndAll}
        tone="danger"
        title={t("sessions.endAll.title")}
        description={t("sessions.endAll.body")}
        closeLabel={t("sessions.endAll.close")}
        onClose={() => {
          setConfirmingEndAll(false);
        }}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirmingEndAll(false);
              }}
            >
              {t("sessions.endAll.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={endSessions.isPending}
              onClick={() => {
                end({ all: true });
              }}
            >
              {t("sessions.endAll.confirm")}
            </Button>
          </>
        }
      />
    </PageLayout>
  );
}

interface SessionCardProps {
  readonly session: AccountSession;
  readonly ending: boolean;
  readonly disabled: boolean;
  readonly onEnd: () => void;
}

function SessionCard({ session, ending, disabled, onEnd }: SessionCardProps) {
  const { t, i18n } = useTranslation("accounts");
  const moment = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const format = (iso: string) => moment.format(new Date(iso));

  return (
    <Card
      title={
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="min-w-0 break-words">{deviceName(session.userAgent, t)}</span>
          {session.current ? <Badge tone="accent">{t("sessions.thisDevice")}</Badge> : null}
          {session.sharedDevice ? <Badge tone="info">{t("sessions.sharedDevice")}</Badge> : null}
        </span>
      }
      actions={
        <Button variant="danger-ghost" loading={ending} disabled={disabled} onClick={onEnd}>
          {t("sessions.end")}
        </Button>
      }
    >
      <DescriptionList
        layout="stacked"
        columns={2}
        items={[
          { label: t("sessions.signedInAt"), value: format(session.signedInAt) },
          { label: t("sessions.lastUsedAt"), value: format(session.lastUsedAt) },
          { label: t("sessions.endsAt"), value: format(session.endsAt) },
          { label: t("sessions.ip"), value: session.ip ?? t("sessions.unknown"), mono: true },
        ]}
      />
    </Card>
  );
}

function isEnding(toEnd: SessionsToEnd | undefined, sessionId: string): boolean {
  return toEnd !== undefined && "sessionId" in toEnd && toEnd.sessionId === sessionId;
}

/** The device as "Firefox on Windows", or whichever of the two the user agent names. */
function deviceName(userAgent: string | null, t: TFunction<"accounts">): string {
  const { browser, system } = describeDevice(userAgent);
  if (browser !== undefined && system !== undefined) {
    return t("sessions.device.browserOnSystem", { browser, system });
  }
  return browser ?? system ?? t("sessions.device.unknown");
}
