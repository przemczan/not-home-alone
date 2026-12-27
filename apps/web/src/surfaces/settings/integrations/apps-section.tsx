import type { Connection, Member } from "@nothomealone/contracts";
import { Button, Card, Icon, Section } from "@nothomealone/design-system";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useEndConnection } from "../../../api/connections.ts";
import { memberName } from "../../../shell/member-name.ts";
import { AppDialog } from "./app-dialog.tsx";
import {
  ConnectionRow,
  ConnectionTile,
  CountedTitle,
  EndConnectionDialog,
} from "../../../shell/connections/connection-parts.tsx";
import {
  abilities,
  reachedModules,
  type ModuleName,
} from "../../../shell/connections/connection-words.ts";

/** What the section's dialog is about: a new app, one to change, or one to end. */
type Shown =
  { readonly kind: "new" } | { readonly kind: "change" | "end"; readonly app: Connection };

interface AppsSectionProps {
  /** The integration sessions, which the screen calls apps. */
  readonly apps: readonly Connection[];
  readonly members: readonly Member[];
  readonly moduleName: ModuleName;
}

/** Home Assistant and other apps: each reads shared items under its own name, with its own token. */
export function AppsSection({ apps, members, moduleName }: AppsSectionProps) {
  const { t } = useTranslation();
  const end = useEndConnection();
  const [shown, setShown] = useState<Shown>();

  function makerOf({ madeBy }: Connection): string | undefined {
    const maker = members.find(({ id }) => id === madeBy);
    return maker === undefined ? undefined : memberName(maker, t);
  }

  function aboutOf(app: Connection): string {
    const maker = makerOf(app);
    const modules = reachedModules(app, moduleName);
    const does = abilities
      .filter((ability) => app.abilities[ability])
      .map((ability) => t(`settings.integrations.does.${ability}`));
    return [
      ...(maker === undefined ? [] : [t("settings.integrations.madeBy", { name: maker })]),
      ...(modules === undefined ? [] : [t("settings.integrations.reads", { modules })]),
      ...(does.length === 0 ? [] : [does.join(", ")]),
      ...(modules === undefined && does.length === 0
        ? [t("settings.integrations.reachesNothing")]
        : []),
    ].join(" · ");
  }

  function close() {
    setShown(undefined);
  }

  const connect = (
    <Button
      variant="secondary"
      iconLeft={<Icon name="plus" size={14} />}
      aria-label={t("settings.integrations.apps.connect")}
      onClick={() => {
        setShown({ kind: "new" });
      }}
    >
      <span className="max-md:hidden">{t("settings.integrations.apps.connect")}</span>
      <span className="md:hidden">{t("settings.integrations.apps.connectShort")}</span>
    </Button>
  );

  return (
    <Section
      title={<CountedTitle title={t("settings.integrations.apps.title")} count={apps.length} />}
      actions={apps.length === 0 ? undefined : connect}
    >
      <Card padding="none">
        {apps.length === 0 ? (
          <div className="flex min-w-0 flex-wrap items-center gap-3.5 px-4 py-4">
            <ConnectionTile icon="plug" />
            <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
              <h3 className="m-0 type-card-title text-foreground">
                {t("settings.integrations.apps.empty")}
              </h3>
              <p className="m-0 type-body-sm text-subtle-foreground">
                {t("settings.integrations.apps.emptyBody")}
              </p>
            </div>
            {connect}
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {apps.map((app) => (
              <ConnectionRow
                key={app.id}
                connection={app}
                lead={<ConnectionTile icon="plug" />}
                about={aboutOf(app)}
                onOpen={() => {
                  setShown({ kind: "change", app });
                }}
              />
            ))}
          </ul>
        )}
      </Card>
      {shown?.kind === "new" ? <AppDialog moduleName={moduleName} onClose={close} /> : null}
      {shown?.kind === "change" ? (
        <AppDialog
          app={shown.app}
          madeBy={makerOf(shown.app)}
          moduleName={moduleName}
          onClose={close}
          onEnd={() => {
            end.reset();
            setShown({ kind: "end", app: shown.app });
          }}
        />
      ) : null}
      {shown?.kind === "end" ? (
        <EndConnectionDialog
          connection={shown.app}
          end={end}
          title={t("settings.integrations.apps.endTitle", { name: shown.app.name })}
          body={t("settings.integrations.apps.endBody")}
          onClose={close}
        />
      ) : null}
    </Section>
  );
}
