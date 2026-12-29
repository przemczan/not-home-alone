import type { Webhook } from "@nothomealone/contracts";
import { Alert, Badge, Icon } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useFormatSince } from "../../../shell/connections/connection-words.ts";
import { RouterButtonLink } from "../../../shell/router-button-link.tsx";

const badges = {
  working: { tone: "success", icon: "check" },
  failing: { tone: "warning", icon: "triangle-alert" },
  "switched-off": { tone: "danger", icon: "power" },
} as const;

/**
 * How a webhook is doing: working, failing and since when, or switched off. One to set up again
 * says so, in place of "Working" and beside the others, which also need dealing with.
 */
export function WebhookStateBadge({
  webhook,
}: {
  readonly webhook: Pick<Webhook, "state" | "failingSince" | "setUpAgain">;
}) {
  const { t } = useTranslation("webhooks");
  const formatSince = useFormatSince();
  const { state, failingSince } = webhook;
  const { tone, icon } = badges[state];
  const doing = (
    <Badge tone={tone} icon={<Icon name={icon} size={14} />}>
      {t(`state.${state}`, { since: failingSince === null ? "" : formatSince(failingSince) })}
    </Badge>
  );
  if (webhook.setUpAgain !== true) return doing;
  return (
    <span className="flex flex-wrap gap-1.5">
      <Badge tone="warning" icon={<Icon name="refresh-cw" size={14} />}>
        {t("state.setUpAgain")}
      </Badge>
      {state === "working" ? null : doing}
    </span>
  );
}

/** Shown in place of the webhooks while their module is off. */
export function ModuleOffAlert() {
  const { t } = useTranslation("webhooks");
  return (
    <Alert
      tone="warning"
      title={t("moduleOff.title")}
      action={
        <RouterButtonLink to="/settings/modules" variant="secondary">
          {t("moduleOff.open")}
        </RouterButtonLink>
      }
    >
      {t("moduleOff.body")}
    </Alert>
  );
}
