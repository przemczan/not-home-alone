import { MAX_WEBHOOKS, type Member, type Webhook } from "@nothomealone/contracts";
import { Alert, Button, Card, Icon, LoadingState, Section } from "@nothomealone/design-system";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ConnectionTile,
  CountedTitle,
  OfflineAlert,
} from "../../../shell/connections/connection-parts.tsx";
import { memberName } from "../../../shell/member-name.ts";
import { useOnline } from "../../../shell/use-online.ts";
import { useFamilyWebhooks } from "./use-family-webhooks.ts";
import { WebhookDialog } from "./webhook-dialog.tsx";
import { ModuleOffAlert, WebhookStateBadge } from "./webhook-parts.tsx";
import { hostOf, useToldAbout } from "./webhook-words.ts";

/** The family's webhooks and how each is doing; a new one is made here, the rest on its own page. */
export function WebhooksSection({ members }: { readonly members: readonly Member[] }) {
  const { t } = useTranslation("webhooks");
  const navigate = useNavigate();
  const { moduleOff, webhooks } = useFamilyWebhooks();
  const [making, setMaking] = useState(false);
  const all = moduleOff ? undefined : webhooks.data?.webhooks;

  const make = (
    <Button
      variant="secondary"
      iconLeft={<Icon name="plus" size={14} />}
      aria-label={t("new")}
      onClick={() => {
        setMaking(true);
      }}
    >
      <span className="max-md:hidden">{t("new")}</span>
      <span className="md:hidden">{t("newShort")}</span>
    </Button>
  );

  return (
    <Section
      title={<CountedTitle title={t("name")} count={all?.length ?? 0} />}
      actions={
        all === undefined || all.length === 0 ? undefined : all.length < MAX_WEBHOOKS ? (
          make
        ) : (
          <span className="type-body-sm text-subtle-foreground">
            {t("full", { most: MAX_WEBHOOKS })}
          </span>
        )
      }
    >
      {moduleOff ? (
        <ModuleOffAlert />
      ) : all === undefined ? (
        <WebhooksNotLoaded webhooks={webhooks} />
      ) : (
        <Card padding="none">
          {all.length === 0 ? (
            <div className="flex min-w-0 flex-wrap items-center gap-3.5 px-4 py-4">
              <ConnectionTile icon="webhook" />
              <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                <h3 className="m-0 type-card-title text-foreground">{t("empty")}</h3>
                <p className="m-0 type-body-sm text-subtle-foreground">{t("emptyBody")}</p>
              </div>
              {make}
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {all.map((webhook) => (
                <WebhookRow
                  key={webhook.id}
                  webhook={webhook}
                  maker={members.find(({ id }) => id === webhook.madeBy)}
                />
              ))}
            </ul>
          )}
        </Card>
      )}
      {making ? (
        <WebhookDialog
          onClose={() => {
            setMaking(false);
          }}
          onMade={({ id }) =>
            void navigate({
              to: "/settings/integrations/webhooks/$webhookId",
              params: { webhookId: id },
            })
          }
        />
      ) : null}
    </Section>
  );
}

/** The section while there is no list to show: loading, offline or failed. */
function WebhooksNotLoaded({
  webhooks,
}: {
  readonly webhooks: ReturnType<typeof useFamilyWebhooks>["webhooks"];
}) {
  const { t } = useTranslation("webhooks");
  const { t: common } = useTranslation();
  const online = useOnline();
  if (!online) return <OfflineAlert />;
  if (webhooks.isError) {
    return (
      <Alert
        tone="danger"
        title={t("loadFailed")}
        action={
          <Button
            variant="secondary"
            iconLeft={<Icon name="refresh-cw" size={14} />}
            loading={webhooks.isFetching}
            onClick={() => void webhooks.refetch()}
          >
            {common("settings.states.tryAgain")}
          </Button>
        }
      />
    );
  }
  return (
    <Card>
      <LoadingState
        label={common("settings.states.loading", { what: t("name") })}
        rows={2}
        slowMessage={common("settings.states.slow")}
      />
    </Card>
  );
}

/** One webhook: where it sends, what about and how it is doing. The whole row opens its page. */
function WebhookRow({
  webhook,
  maker,
}: {
  readonly webhook: Webhook;
  readonly maker: Member | undefined;
}) {
  const { t: common } = useTranslation();
  const toldAbout = useToldAbout();
  const about = [
    ...(maker === undefined
      ? []
      : [common("settings.integrations.madeBy", { name: memberName(maker, common) })]),
    hostOf(webhook),
    toldAbout(webhook),
  ].join(" · ");
  return (
    <li className="border-b border-solid border-border last:border-b-0">
      <Link
        to="/settings/integrations/webhooks/$webhookId"
        params={{ webhookId: webhook.id }}
        className="flex min-h-row w-full min-w-0 items-center gap-3.5 px-4 py-3 text-foreground no-underline hover:bg-accent focus-ring-inset"
      >
        <ConnectionTile icon="webhook" />
        <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1.5 md:flex-row md:items-center">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="type-body wrap-anywhere text-foreground">{webhook.name}</span>
            <span className="type-body-sm wrap-anywhere text-subtle-foreground">{about}</span>
          </span>
          <span className="flex flex-none">
            <WebhookStateBadge webhook={webhook} />
          </span>
        </span>
        <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
      </Link>
    </li>
  );
}
