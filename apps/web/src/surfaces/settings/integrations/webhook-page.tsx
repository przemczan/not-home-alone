import {
  WEBHOOK_TEST_EVENT_TYPE,
  type Webhook,
  type WebhookDelivery,
  type WebhookTestResult,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  DescriptionList,
  Dialog,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  PageLayout,
  useToast,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../../api/members.ts";
import {
  useChangeWebhook,
  useEndWebhook,
  useReplaceWebhookSecret,
  useTestWebhook,
  useWebhookDeliveries,
} from "../../../api/webhooks.ts";
import { AdminGate } from "../../../shell/admin-gate.tsx";
import { OfflineAlert } from "../../../shell/connections/connection-parts.tsx";
import { useFormatSince } from "../../../shell/connections/connection-words.ts";
import { memberName } from "../../../shell/member-name.ts";
import { RouterButtonLink, RouterIconButtonLink } from "../../../shell/router-button-link.tsx";
import { useOnline } from "../../../shell/use-online.ts";
import { useFamilyWebhooks } from "./use-family-webhooks.ts";
import { isNew, WebhookDeliveries } from "./webhook-deliveries.tsx";
import { EditWebhookDialog } from "./webhook-dialog.tsx";
import { ModuleOffAlert, WebhookStateBadge } from "./webhook-parts.tsx";
import { WebhookSecretDialog } from "./webhook-secret-dialog.tsx";
import { isAboutPlaces, useCause, useWebhookErrorWords } from "./webhook-words.ts";

const integrationsPath = "/settings/integrations";

/**
 * One webhook (docs/integrations/webhooks.md): how it is doing, its last deliveries, and all an
 * admin does with it: a test, a change, a new signing secret, switching it on or off, ending it.
 */
export function WebhookPage({ webhookId }: { readonly webhookId: string }) {
  return (
    <AdminGate>
      <LoadedWebhook webhookId={webhookId} />
    </AdminGate>
  );
}

/** The webhook once its list is read, or why there is none to show. */
function LoadedWebhook({ webhookId }: { readonly webhookId: string }) {
  const { t } = useTranslation("webhooks");
  const { t: common } = useTranslation();
  const online = useOnline();
  const { moduleOff, webhooks } = useFamilyWebhooks();

  if (moduleOff) {
    return (
      <WithoutWebhook>
        <ModuleOffAlert />
      </WithoutWebhook>
    );
  }
  if (webhooks.data !== undefined) {
    const webhook = webhooks.data.webhooks.find(({ id }) => id === webhookId);
    if (webhook !== undefined) {
      return <WebhookDetails webhook={webhook} readAt={new Date(webhooks.dataUpdatedAt)} />;
    }
    // One just made may not be in the list read before it.
    if (!webhooks.isFetching) {
      return (
        <WithoutWebhook>
          <Card padding="none">
            <EmptyState
              icon="webhook"
              title={t("page.goneTitle")}
              description={t("page.goneBody")}
              action={
                <RouterButtonLink to={integrationsPath} variant="secondary">
                  {t("page.all")}
                </RouterButtonLink>
              }
            />
          </Card>
        </WithoutWebhook>
      );
    }
  }
  return (
    <WithoutWebhook>
      {!online ? (
        <OfflineAlert />
      ) : webhooks.isError ? (
        <ErrorState
          title={t("loadFailed")}
          onRetry={() => void webhooks.refetch()}
          retryLabel={common("settings.states.tryAgain")}
          retrying={webhooks.isFetching}
        />
      ) : (
        <Card padding="none">
          <LoadingState label={t("page.loading")} slowMessage={common("settings.states.slow")} />
        </Card>
      )}
    </WithoutWebhook>
  );
}

function BackLink() {
  const { t } = useTranslation("webhooks");
  return (
    <RouterIconButtonLink
      to={integrationsPath}
      label={t("page.back")}
      icon={<Icon name="arrow-left" size={20} />}
    />
  );
}

/** The page while there is no webhook to show. */
function WithoutWebhook({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("webhooks");
  return (
    <PageLayout>
      <PageHeader back={<BackLink />} title={t("page.unknown")} />
      {children}
    </PageLayout>
  );
}

/** What an admin is asked in a dialog. */
type Asking = "edit" | "end";

function WebhookDetails({ webhook, readAt }: { readonly webhook: Webhook; readonly readAt: Date }) {
  const { t } = useTranslation("webhooks");
  const online = useOnline();
  const deliveries = useWebhookDeliveries(webhook.id);
  const [failedTest, setFailedTest] = useState<WebhookTestResult>();
  const [asking, setAsking] = useState<Asking>();
  const close = () => {
    setAsking(undefined);
  };
  const nothingSent =
    webhook.state === "working" &&
    webhook.setUpAgain !== true &&
    deliveries.data?.deliveries.length === 0 &&
    isNew(webhook, readAt);
  return (
    <PageLayout>
      <PageHeader
        back={<BackLink />}
        title={webhook.name}
        details={
          nothingSent ? (
            <Badge>{t("state.nothingSent")}</Badge>
          ) : (
            <WebhookStateBadge webhook={webhook} />
          )
        }
      />
      {online ? null : <OfflineAlert />}
      {failedTest === undefined ? null : (
        <FailedTestAlert
          result={failedTest}
          onClose={() => {
            setFailedTest(undefined);
          }}
        />
      )}
      {webhook.setUpAgain === true ? <SetUpAgainAlert webhook={webhook} onAsk={setAsking} /> : null}
      <StateAlert webhook={webhook} deliveries={deliveries.data?.deliveries ?? []} />
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-with-aside lg:gap-8">
        <WebhookDeliveries webhook={webhook} deliveries={deliveries} />
        <div className="flex min-w-0 flex-col gap-4">
          <AboutCard webhook={webhook} />
          <WebhookActions webhook={webhook} onTested={setFailedTest} onAsk={setAsking} />
        </div>
      </div>
      {asking === "edit" ? <EditWebhookDialog webhook={webhook} onClose={close} /> : null}
      {asking === "end" ? <EndWebhookDialog webhook={webhook} onClose={close} /> : null}
    </PageLayout>
  );
}

/** Why a test just sent didn't arrive. */
function FailedTestAlert({
  result,
  onClose,
}: {
  readonly result: WebhookTestResult;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("webhooks");
  const { t: common } = useTranslation();
  const causeOf = useCause();
  return (
    <Alert
      live
      tone="danger"
      title={t("testResult.failed")}
      closeLabel={common("settings.integrations.close")}
      onClose={onClose}
    >
      {causeOf(result)}
      {result.failure === null ? ` ${t("testResult.checkAnswer")}` : null}
    </Alert>
  );
}

/**
 * Says that events the webhook was sent have ended, until an admin chooses others or, while some
 * are left, says it is fine
 * (docs/integrations/decisions/0008-places-for-connections.md#how-home-or-away-ends-user).
 */
function SetUpAgainAlert({
  webhook,
  onAsk,
}: {
  readonly webhook: Webhook;
  readonly onAsk: (what: Asking) => void;
}) {
  const { t } = useTranslation("webhooks");
  const online = useOnline();
  const errorWords = useWebhookErrorWords();
  const change = useChangeWebhook(webhook.id);
  const left = webhook.events.length;
  return (
    <>
      <Alert
        live={false}
        tone="warning"
        title={t("setUpAgain.title")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={!online || change.isPending}
              onClick={() => {
                onAsk("edit");
              }}
            >
              {t("setUpAgain.choose")}
            </Button>
            {left === 0 ? (
              <Button
                variant="danger-ghost"
                disabled={!online}
                onClick={() => {
                  onAsk("end");
                }}
              >
                {t("page.end")}
              </Button>
            ) : (
              <Button
                variant="ghost"
                loading={change.isPending}
                disabled={!online}
                onClick={() => {
                  change.mutate({ setUpAgain: false });
                }}
              >
                {t("setUpAgain.fine")}
              </Button>
            )}
          </div>
        }
      >
        {left === 0
          ? t("setUpAgain.endedNothingLeft")
          : t("setUpAgain.endedSomeLeft", { count: left })}{" "}
        {t("setUpAgain.whatToDo")}
      </Alert>
      {change.error === null ? null : <Alert tone="danger">{errorWords(change.error)}</Alert>}
    </>
  );
}

/** Why nothing gets through, while the webhook is failing or off, and what happens next. */
function StateAlert({
  webhook,
  deliveries,
}: {
  readonly webhook: Webhook;
  readonly deliveries: readonly WebhookDelivery[];
}) {
  const { t } = useTranslation("webhooks");
  const causeOf = useCause();
  const formatSince = useFormatSince();
  const { failingSince, switchedOffBecause, events } = webhook;

  if (switchedOffBecause !== null) {
    return (
      <Alert
        tone={switchedOffBecause === "admin" ? "info" : "danger"}
        title={t(`off.${switchedOffBecause}.title`)}
      >
        {t(`off.${switchedOffBecause}.body`)}
      </Alert>
    );
  }
  if (failingSince === null) return null;

  // A test changes nothing about how the webhook is doing, so it isn't why.
  const lastFailure = deliveries
    .filter(
      ({ eventType, state, lastTriedAt }) =>
        eventType !== WEBHOOK_TEST_EVENT_TYPE && state !== "delivered" && lastTriedAt !== null,
    )
    .toSorted((a, b) => (b.lastTriedAt ?? "").localeCompare(a.lastTriedAt ?? ""))[0];
  const cause = lastFailure === undefined ? undefined : causeOf(lastFailure);
  return (
    <Alert tone="warning" title={t("failing.title", { since: formatSince(failingSince) })}>
      {[
        ...(cause === undefined ? [] : [cause]),
        ...(events.length > 0 && events.every(isAboutPlaces) ? [] : [t("failing.retries")]),
        ...(events.some(isAboutPlaces) ? [t("failing.retriesPlaces")] : []),
        t("failing.after"),
      ].join(" ")}
    </Alert>
  );
}

function AboutCard({ webhook }: { readonly webhook: Webhook }) {
  const { t, i18n } = useTranslation("webhooks");
  const { t: common } = useTranslation();
  const members = useMembers();
  const maker = members.data?.members.find(({ id }) => id === webhook.madeBy);
  const madeOn = new Intl.DateTimeFormat(i18n.language, { dateStyle: "long" }).format(
    new Date(webhook.createdAt),
  );
  return (
    <Card title={t("page.about")}>
      <DescriptionList
        layout="stacked"
        items={[
          {
            label: t("page.address"),
            value: (
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="type-mono wrap-anywhere">{webhook.address}</span>
                {webhook.inHomeNetwork ? (
                  <span className="type-body-sm text-subtle-foreground">
                    {t("page.homeNetwork")}
                  </span>
                ) : null}
              </span>
            ),
          },
          {
            label: t("page.toldAbout"),
            value:
              webhook.events.length === 0 ? (
                t("page.toldNothing")
              ) : (
                <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                  {webhook.events.map((event) => (
                    <li key={event}>{t(`events.${event}`)}</li>
                  ))}
                </ul>
              ),
          },
          {
            label: t("page.madeBy"),
            value:
              maker === undefined
                ? madeOn
                : t("page.madeByOn", { name: memberName(maker, common), date: madeOn }),
          },
        ]}
      />
    </Card>
  );
}

function WebhookActions({
  webhook,
  onTested,
  onAsk,
}: {
  readonly webhook: Webhook;
  /** Given why the last test failed, or undefined once a new one is sent or arrived. */
  readonly onTested: (failed: WebhookTestResult | undefined) => void;
  readonly onAsk: (what: Asking) => void;
}) {
  const { t } = useTranslation("webhooks");
  const toast = useToast();
  const online = useOnline();
  const errorWords = useWebhookErrorWords();
  const test = useTestWebhook(webhook.id);
  const change = useChangeWebhook(webhook.id);
  const replaceSecret = useReplaceWebhookSecret(webhook.id);
  const [secret, setSecret] = useState<string>();
  const isOff = webhook.state === "switched-off";
  const error = test.error ?? change.error ?? replaceSecret.error;

  function forgetErrors() {
    test.reset();
    change.reset();
    replaceSecret.reset();
  }

  function sendTest() {
    forgetErrors();
    onTested(undefined);
    test.mutate(undefined, {
      onSuccess: (result) => {
        if (result.delivered) {
          toast.show({
            tone: "success",
            title: t("testResult.arrived", { status: result.status }),
          });
        } else {
          onTested(result);
        }
      },
    });
  }

  function switchTo(on: boolean) {
    forgetErrors();
    change.mutate(
      { on },
      {
        onSuccess: ({ name }) => {
          toast.show({
            tone: "success",
            title: t(on ? "page.switchedOn" : "page.switchedOff", { name }),
          });
        },
      },
    );
  }

  function ask(what: Asking) {
    forgetErrors();
    onAsk(what);
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {error === null ? null : <Alert tone="danger">{errorWords(error)}</Alert>}
      {isOff ? (
        <Button
          variant="primary"
          fullWidth
          iconLeft={<Icon name="power" size={14} />}
          loading={change.isPending}
          disabled={!online}
          onClick={() => {
            switchTo(true);
          }}
        >
          {t("page.switchOn")}
        </Button>
      ) : null}
      <Button
        variant="secondary"
        fullWidth
        iconLeft={<Icon name="send" size={14} />}
        loading={test.isPending}
        disabled={!online}
        onClick={sendTest}
      >
        {t("page.test")}
      </Button>
      <Button
        variant="secondary"
        fullWidth
        iconLeft={<Icon name="pencil" size={14} />}
        disabled={!online}
        onClick={() => {
          ask("edit");
        }}
      >
        {t("page.edit")}
      </Button>
      <Button
        variant="secondary"
        fullWidth
        iconLeft={<Icon name="key-round" size={14} />}
        loading={replaceSecret.isPending}
        disabled={!online}
        onClick={() => {
          forgetErrors();
          replaceSecret.mutate(undefined, {
            onSuccess: (made) => {
              setSecret(made.secret);
            },
          });
        }}
      >
        {t("page.newSecret")}
      </Button>
      {isOff ? null : (
        <Button
          variant="secondary"
          fullWidth
          iconLeft={<Icon name="power" size={14} />}
          loading={change.isPending}
          disabled={!online}
          onClick={() => {
            switchTo(false);
          }}
        >
          {t("page.switchOff")}
        </Button>
      )}
      <Button
        variant="danger-ghost"
        fullWidth
        iconLeft={<Icon name="x" size={14} />}
        disabled={!online}
        onClick={() => {
          ask("end");
        }}
      >
        {t("page.end")}
      </Button>
      {secret === undefined ? null : (
        <WebhookSecretDialog
          secret={secret}
          replaced
          onDone={() => {
            setSecret(undefined);
          }}
        />
      )}
    </div>
  );
}

/** Asks before ending a webhook, as it can't be undone; a refusal stays in it. */
function EndWebhookDialog({
  webhook,
  onClose,
}: {
  readonly webhook: Webhook;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("webhooks");
  const { t: common } = useTranslation();
  const toast = useToast();
  const online = useOnline();
  const navigate = useNavigate();
  const errorWords = useWebhookErrorWords();
  const end = useEndWebhook(webhook.id);
  return (
    <Dialog
      tone="danger"
      title={t("page.endTitle", { name: webhook.name })}
      description={t("page.endBody")}
      closeLabel={common("settings.integrations.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {common("settings.integrations.cancel")}
          </Button>
          <Button
            variant="danger"
            loading={end.isPending}
            disabled={!online}
            onClick={() => {
              end.mutate(undefined, {
                onSuccess: () => {
                  toast.show({ tone: "success", title: t("page.ended", { name: webhook.name }) });
                  void navigate({ to: integrationsPath, replace: true });
                },
              });
            }}
          >
            {t("page.end")}
          </Button>
        </>
      }
    >
      {!online ? (
        <OfflineAlert />
      ) : end.error === null ? null : (
        <Alert tone="danger">{errorWords(end.error)}</Alert>
      )}
    </Dialog>
  );
}
