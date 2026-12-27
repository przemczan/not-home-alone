import {
  WEBHOOK_TEST_EVENT_TYPE,
  type Webhook,
  type WebhookDelivery,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  cn,
  EmptyState,
  Icon,
  LoadingState,
  Section,
  type IconName,
} from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { useWebhookDeliveries } from "../../../api/webhooks.ts";
import { CountedTitle } from "../../../shell/connections/connection-parts.tsx";
import { sentEventKey, useFormatDeliveryTime } from "./webhook-words.ts";

/** How many deliveries show before the rest are unfolded. */
const SHOWN_AT_FIRST = 5;

/** How long the server keeps a finished delivery (docs/integrations/webhooks.md#retries-and-giving-up). */
const KEPT_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether nothing was ever sent, told for sure only while a delivery would still be kept. */
export function isNew(webhook: Webhook, now: Date): boolean {
  return now.getTime() - new Date(webhook.createdAt).getTime() < KEPT_FOR_MS;
}

/** The columns from 768px: the event, its time, its tries and what was answered. */
const columns = "md:grid md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_3.5rem_minmax(0,3fr)] md:gap-3";

/** A webhook's last deliveries, tests included: a table from 768px, stacked lines on a phone. */
export function WebhookDeliveries({
  webhook,
  deliveries,
}: {
  readonly webhook: Webhook;
  readonly deliveries: ReturnType<typeof useWebhookDeliveries>;
}) {
  const { t } = useTranslation("webhooks");
  const all = deliveries.data?.deliveries;
  return (
    <Section title={<CountedTitle title={t("deliveries.title")} count={all?.length ?? 0} />}>
      {all === undefined ? (
        <DeliveriesNotLoaded deliveries={deliveries} />
      ) : (
        <DeliveryList webhook={webhook} deliveries={all} readAt={deliveries.dataUpdatedAt} />
      )}
      <p className="m-0 type-body-sm text-subtle-foreground">{t("deliveries.kept")}</p>
    </Section>
  );
}

function DeliveriesNotLoaded({
  deliveries,
}: {
  readonly deliveries: ReturnType<typeof useWebhookDeliveries>;
}) {
  const { t } = useTranslation("webhooks");
  const { t: common } = useTranslation();
  return deliveries.isError ? (
    <Alert
      tone="danger"
      title={t("deliveries.loadFailed")}
      action={
        <Button
          variant="secondary"
          iconLeft={<Icon name="refresh-cw" size={14} />}
          loading={deliveries.isFetching}
          onClick={() => void deliveries.refetch()}
        >
          {common("settings.states.tryAgain")}
        </Button>
      }
    />
  ) : (
    <Card>
      <LoadingState
        label={t("deliveries.loading")}
        rows={3}
        slowMessage={common("settings.states.slow")}
      />
    </Card>
  );
}

function DeliveryList({
  webhook,
  deliveries,
  readAt,
}: {
  readonly webhook: Webhook;
  readonly deliveries: readonly WebhookDelivery[];
  readonly readAt: number;
}) {
  const { t } = useTranslation("webhooks");
  const [unfolded, setUnfolded] = useState(false);
  const now = new Date(readAt);

  if (deliveries.length === 0) {
    const words = isNew(webhook, now) ? "empty" : "emptyLately";
    return (
      <Card padding="none">
        <EmptyState
          icon="webhook"
          title={t(`deliveries.${words}`)}
          description={t(`deliveries.${words}Body`)}
        />
      </Card>
    );
  }
  const shown = unfolded ? deliveries : deliveries.slice(0, SHOWN_AT_FIRST);
  const more = deliveries.length - shown.length;
  return (
    <Card padding="none">
      {/* Each row names its own parts to a screen reader, so the heads are for sight alone. */}
      <div
        aria-hidden="true"
        className={cn("hidden px-4 py-2.5 type-body-sm text-subtle-foreground", columns)}
      >
        <span>{t("deliveries.event")}</span>
        <span>{t("deliveries.time")}</span>
        <span>{t("deliveries.tries")}</span>
        <span>{t("deliveries.answer")}</span>
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map((delivery) => (
          <DeliveryRow key={delivery.id} delivery={delivery} now={now} />
        ))}
      </ul>
      {more === 0 ? null : (
        <button
          type="button"
          className="flex min-h-control-md w-full cursor-pointer items-center gap-2 border-0 border-t border-solid border-border bg-transparent px-4 type-label text-muted-foreground hover:bg-accent hover:text-foreground focus-ring-inset"
          onClick={() => {
            setUnfolded(true);
          }}
        >
          <Icon name="chevron-down" size={16} />
          {t("deliveries.showMore", { count: more })}
        </button>
      )}
    </Card>
  );
}

const outcomes = {
  delivered: { icon: "check", colour: "text-success-foreground" },
  waiting: { icon: "refresh-cw", colour: "text-warning-foreground" },
  "given-up": { icon: "x", colour: "text-destructive-text" },
} as const satisfies Record<
  WebhookDelivery["state"],
  { readonly icon: IconName; readonly colour: string }
>;

function DeliveryRow({
  delivery,
  now,
}: {
  readonly delivery: WebhookDelivery;
  readonly now: Date;
}) {
  const { t } = useTranslation("webhooks");
  const formatTime = useFormatDeliveryTime(now);
  const { eventType, state, tries, status, failure, nextTryAt } = delivery;
  const key = sentEventKey(eventType);
  const time = formatTime(delivery.createdAt);
  const { icon, colour } = outcomes[state];

  const reason =
    failure !== null
      ? t(`deliveries.failure.${failure}`)
      : status !== null
        ? String(status)
        : t(state === "waiting" ? "deliveries.notTried" : "deliveries.neverTried");
  const answer =
    state === "delivered"
      ? [t("deliveries.delivered"), ...(status === null ? [] : [status])].join(" · ")
      : reason;
  const next =
    state === "given-up"
      ? t(eventType === WEBHOOK_TEST_EVENT_TYPE ? "deliveries.testOnce" : "deliveries.givenUp")
      : nextTryAt === null
        ? undefined
        : t("deliveries.nextTry", { when: formatTime(nextTryAt, { timeToday: true }) });

  return (
    <li
      className={cn(
        "flex min-w-0 flex-col gap-1 border-b border-solid border-border px-4 py-3 type-body-sm text-muted-foreground last:border-b-0 md:items-center md:border-t md:border-b-0",
        columns,
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span className="type-body wrap-anywhere text-foreground">
          {key === undefined ? eventType : t(key)}
        </span>
        <span className="wrap-anywhere text-subtle-foreground max-md:hidden">{eventType}</span>
      </span>
      <span className="md:hidden">
        {time} · {t("deliveries.triesCount", { tries })}
      </span>
      <span className="max-md:hidden">{time}</span>
      <span className="max-md:hidden">
        <span className="sr-only">{t("deliveries.triesCount", { tries })}</span>
        <span aria-hidden="true">{tries}</span>
      </span>
      <span className={cn("flex min-w-0 items-start gap-1.5", colour)}>
        <Icon name={icon} size={16} className="mt-0.5 flex-none" />
        <span className="flex min-w-0 flex-col">
          <span className="wrap-anywhere">{answer}</span>
          {next === undefined ? null : <span className="text-subtle-foreground">{next}</span>}
        </span>
      </span>
    </li>
  );
}
