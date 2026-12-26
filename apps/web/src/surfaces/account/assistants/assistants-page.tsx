import type { Assistant, SignedInMember } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Icon,
  LoadingState,
  Section,
} from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEndOwnAssistant, useOwnAssistants } from "../../../api/assistants.ts";
import { useSession } from "../../../api/session.ts";
import { useAssistantRefusalWords } from "../../../shell/connections/assistant-refusal.ts";
import {
  ConnectionRow,
  ConnectionTile,
  CountedTitle,
  EndConnectionDialog,
  OfflineAlert,
} from "../../../shell/connections/connection-parts.tsx";
import { useModuleName, type ModuleName } from "../../../shell/connections/connection-words.ts";
import { RouterButtonLink } from "../../../shell/router-button-link.tsx";
import type { WebSurface } from "../../../shell/surfaces.ts";
import { useOnline } from "../../../shell/use-online.ts";
import { AccountLayout } from "../account-layout.tsx";
import { AddressCard } from "./address-card.tsx";
import { AssistantDialog } from "./assistant-dialog.tsx";

/**
 * Account › Assistants: the member's own assistants, what each may use, and the address that
 * connects another (docs/integrations/spec.md#settings--integrations).
 */
export function AssistantsPage({ surfaces }: { readonly surfaces: readonly WebSurface[] }) {
  const { t } = useTranslation("accounts");
  const session = useSession();
  const moduleName = useModuleName(surfaces);
  return (
    <AccountLayout current="assistants" intro={t("assistants.intro")}>
      {session.data?.signedIn === true ? (
        <OwnAssistants member={session.data.member} moduleName={moduleName} />
      ) : null}
    </AccountLayout>
  );
}

interface OwnAssistantsProps {
  readonly member: SignedInMember;
  readonly moduleName: ModuleName;
}

function OwnAssistants({ member, moduleName }: OwnAssistantsProps) {
  const { t } = useTranslation("accounts");
  const online = useOnline();
  const own = useOwnAssistants();
  const wordsOf = useAssistantRefusalWords(member);

  if (own.data === undefined) {
    if (!online) return <OfflineAlert />;
    if (own.isError) {
      return (
        <Alert
          tone="danger"
          title={t("assistants.loadFailed")}
          action={
            <Button
              variant="secondary"
              iconLeft={<Icon name="refresh-cw" size={14} />}
              loading={own.isFetching}
              onClick={() => void own.refetch()}
            >
              {t("states.tryAgain")}
            </Button>
          }
        >
          {t("assistants.loadFailedBody")}
        </Alert>
      );
    }
    return (
      <Card>
        <LoadingState label={t("states.loading")} rows={2} slowMessage={t("states.slow")} />
      </Card>
    );
  }

  const { assistants, allowed, offeredModules, address } = own.data;
  const refusal =
    member.role === "child"
      ? "child"
      : !allowed
        ? "not-allowed"
        : offeredModules.length === 0
          ? "no-modules"
          : undefined;
  const refused = refusal === undefined ? undefined : wordsOf(refusal);
  return (
    <>
      {assistants.length === 0 ? null : (
        <AssistantList assistants={assistants} offered={offeredModules} moduleName={moduleName} />
      )}
      {refused === undefined ? (
        <AddressCard address={address} />
      ) : (
        <Card>
          <EmptyState
            icon="bot"
            title={refused.title}
            description={refused.body}
            action={
              refused.canChange ? (
                <RouterButtonLink to="/settings/integrations" variant="secondary">
                  {t("assistants.openSettings")}
                </RouterButtonLink>
              ) : undefined
            }
          />
        </Card>
      )}
    </>
  );
}

/** The one opened to change, or the one asked about before it ends. */
type Shown = { readonly kind: "open" | "end"; readonly assistant: Assistant };

function AssistantList({
  assistants,
  offered,
  moduleName,
}: {
  readonly assistants: readonly Assistant[];
  readonly offered: Parameters<typeof AssistantDialog>[0]["offered"];
  readonly moduleName: ModuleName;
}) {
  const { t } = useTranslation("accounts");
  const end = useEndOwnAssistant();
  const [shown, setShown] = useState<Shown>();

  function close() {
    setShown(undefined);
  }

  return (
    <Section title={<CountedTitle title={t("assistants.yours")} count={assistants.length} />}>
      <Card padding="none">
        <ul className="m-0 flex list-none flex-col p-0">
          {assistants.map((assistant) => (
            <ConnectionRow
              key={assistant.id}
              connection={assistant}
              lead={<ConnectionTile icon="bot" />}
              about={assistant.modules.map(moduleName).join(", ") || t("assistants.nothingTicked")}
              onOpen={() => {
                setShown({ kind: "open", assistant });
              }}
            />
          ))}
        </ul>
      </Card>
      {shown?.kind === "open" ? (
        <AssistantDialog
          assistant={shown.assistant}
          offered={offered}
          moduleName={moduleName}
          onClose={close}
          onEnd={() => {
            end.reset();
            setShown({ kind: "end", assistant: shown.assistant });
          }}
        />
      ) : null}
      {shown?.kind === "end" ? (
        <EndConnectionDialog
          connection={shown.assistant}
          end={end}
          title={t("assistants.endTitle", { name: shown.assistant.name })}
          body={t("assistants.endBody")}
          onClose={close}
        />
      ) : null}
    </Section>
  );
}
