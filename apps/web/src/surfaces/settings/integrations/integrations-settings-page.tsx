import { Alert, Button, Card, Icon, LoadingState, Section } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useConnections } from "../../../api/connections.ts";
import { useMembers } from "../../../api/members.ts";
import type { WebSurface } from "../../../shell/surfaces.ts";
import { useOnline } from "../../../shell/use-online.ts";
import { AdminGate } from "../../../shell/admin-gate.tsx";
import { SettingsLayout } from "../settings-layout.tsx";
import { AiProviderSection } from "./ai-provider-section.tsx";
import { AppsSection } from "./apps-section.tsx";
import { AssistantsSection } from "./assistants-section.tsx";
import { WebhooksSection } from "./webhooks-section.tsx";
import { OfflineAlert } from "../../../shell/connections/connection-parts.tsx";
import { useModuleName } from "../../../shell/connections/connection-words.ts";

/**
 * Settings › Integrations: what the family connects, a section for each kind of connection
 * (docs/integrations/spec.md#settings--integrations). An admin sees what each may reach and when it
 * was last used, and ends any of them.
 */
export function IntegrationsSettingsPage({
  surfaces,
}: {
  readonly surfaces: readonly WebSurface[];
}) {
  const { t } = useTranslation();
  return (
    <AdminGate>
      <SettingsLayout current="integrations" intro={t("settings.integrations.intro")}>
        <Connections surfaces={surfaces} />
      </SettingsLayout>
    </AdminGate>
  );
}

function Connections({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t } = useTranslation();
  const online = useOnline();
  const connections = useConnections();
  const members = useMembers();
  const moduleName = useModuleName(surfaces);

  // Once loaded, the list stays through a failed refresh, so an open dialog and its token do too.
  if (connections.data === undefined) {
    if (!online) {
      return <OfflineAlert />;
    }
    if (connections.isError) {
      return (
        <Alert
          tone="danger"
          title={t("settings.integrations.loadFailed.title")}
          action={
            <Button
              variant="secondary"
              iconLeft={<Icon name="refresh-cw" size={14} />}
              loading={connections.isFetching}
              onClick={() => void connections.refetch()}
            >
              {t("settings.states.tryAgain")}
            </Button>
          }
        >
          {t("settings.integrations.loadFailed.body")}
        </Alert>
      );
    }
  }
  if (connections.data === undefined || members.isPending) {
    const title = t("settings.integrations.apps.title");
    return (
      <Section title={title}>
        <Card>
          <LoadingState
            label={t("settings.states.loading", { what: title })}
            rows={2}
            slowMessage={t("settings.states.slow")}
          />
        </Card>
      </Section>
    );
  }

  const all = connections.data.connections;
  const assistants = all.filter(({ kind }) => kind === "assistant");
  const shared = { members: members.data?.members ?? [], moduleName };
  // In the design's order: Assistants, the apps, Webhooks and the AI provider.
  return (
    <>
      <AssistantsSection assistants={assistants} {...shared} />
      <AppsSection apps={all.filter(({ kind }) => kind === "integration-session")} {...shared} />
      <WebhooksSection members={shared.members} />
      <AiProviderSection moduleName={moduleName} />
    </>
  );
}
