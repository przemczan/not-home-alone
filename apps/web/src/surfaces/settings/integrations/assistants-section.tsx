import { shownMemberColour, type Connection, type Member } from "@nothomealone/contracts";
import { Avatar, Button, Card, Dialog, Section } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEndConnection } from "../../../api/connections.ts";
import { memberName } from "../../../shell/member-name.ts";
import { AssistantSettingsFields } from "./assistant-settings-fields.tsx";
import {
  ConnectionDetails,
  ConnectionRow,
  CountedTitle,
  EndButton,
  EndConnectionDialog,
} from "../../../shell/connections/connection-parts.tsx";
import { reachedModules, type ModuleName } from "../../../shell/connections/connection-words.ts";

interface AssistantsSectionProps {
  readonly assistants: readonly Connection[];
  readonly members: readonly Member[];
  readonly moduleName: ModuleName;
}

/**
 * Members' assistants: whether members may connect one and what it may be offered, then those there
 * are. Each acts as its member, who alone changes it, so an admin only sees what it may use and ends
 * it.
 */
export function AssistantsSection({ assistants, members, moduleName }: AssistantsSectionProps) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<Connection>();
  const end = useEndConnection();
  const [ending, setEnding] = useState<Connection>();

  function memberOf({ memberId }: Connection): Member | undefined {
    return members.find(({ id }) => id === memberId);
  }
  function nameOf(assistant: Connection): string {
    const member = memberOf(assistant);
    return member === undefined ? "" : memberName(member, t);
  }

  return (
    <Section
      title={
        <CountedTitle
          title={t("settings.integrations.assistants.title")}
          count={assistants.length}
        />
      }
    >
      <Card padding="none">
        <AssistantSettingsFields
          assistants={assistants.map((assistant) => ({
            name: assistant.name,
            memberName: nameOf(assistant),
          }))}
          moduleName={moduleName}
        />
        {assistants.length === 0 ? null : (
          <ul className="m-0 flex list-none flex-col border-t border-solid border-border p-0">
            {assistants.map((assistant) => {
              const member = memberOf(assistant);
              const modules = reachedModules(assistant, moduleName);
              return (
                <ConnectionRow
                  key={assistant.id}
                  connection={assistant}
                  lead={
                    // The row says whom it acts as; the avatar is decoration here.
                    <span aria-hidden="true" className="grid flex-none">
                      <Avatar
                        size="lg"
                        name={member?.displayName ?? ""}
                        {...(member === undefined ? {} : { color: shownMemberColour(member) })}
                        {...(member?.avatarUrl == null ? {} : { src: member.avatarUrl })}
                      />
                    </span>
                  }
                  about={[
                    t("settings.integrations.assistants.actsAs", { name: nameOf(assistant) }),
                    modules ?? t("settings.integrations.reachesNothing"),
                  ].join(" · ")}
                  onOpen={() => {
                    setOpened(assistant);
                  }}
                />
              );
            })}
          </ul>
        )}
      </Card>
      {opened === undefined ? null : (
        <AssistantDialog
          assistant={opened}
          memberName={nameOf(opened)}
          modules={reachedModules(opened, moduleName)}
          onClose={() => {
            setOpened(undefined);
          }}
          onEnd={() => {
            setOpened(undefined);
            end.reset();
            setEnding(opened);
          }}
        />
      )}
      {ending === undefined ? null : (
        <EndConnectionDialog
          connection={ending}
          end={end}
          title={t("settings.integrations.assistants.endTitle", {
            assistant: ending.name,
            name: nameOf(ending),
          })}
          body={t("settings.integrations.assistants.endBody", { name: nameOf(ending) })}
          onClose={() => {
            setEnding(undefined);
          }}
        />
      )}
    </Section>
  );
}

function AssistantDialog({
  assistant,
  memberName: name,
  modules,
  onClose,
  onEnd,
}: {
  readonly assistant: Connection;
  readonly memberName: string;
  readonly modules: string | undefined;
  readonly onClose: () => void;
  readonly onEnd: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      title={t("settings.integrations.assistants.openTitle", { assistant: assistant.name, name })}
      closeLabel={t("settings.integrations.close")}
      onClose={onClose}
      actions={
        <>
          <span className="mr-auto">
            <EndButton onEnd={onEnd} />
          </span>
          <Button variant="secondary" onClick={onClose}>
            {t("settings.integrations.close")}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <ConnectionDetails connection={assistant} madeBy={name} />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="m-0 type-label text-foreground">
            {t("settings.integrations.assistants.mayUse")}
          </h3>
          <p className="m-0 type-body text-foreground">
            {modules ?? t("settings.integrations.assistants.mayUseNothing")}
          </p>
          <p className="m-0 type-caption text-subtle-foreground">
            {t("settings.integrations.assistants.onlyMember", { name })}
          </p>
        </div>
      </div>
    </Dialog>
  );
}
