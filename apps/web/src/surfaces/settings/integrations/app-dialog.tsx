import {
  CONNECTION_NAME_MAX_LENGTH,
  integrationSessionModules,
  type Connection,
  type ConnectionAbilities,
  type ConnectionWithToken,
  type IntegrationSessionModule,
  type IntegrationSessionPermission,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Checkbox,
  Field,
  FormDialog,
  Input,
  Switch,
  useToast,
} from "@nothomealone/design-system";
import { useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useChangeIntegrationSession,
  useCreateIntegrationSession,
  useReplaceIntegrationSessionToken,
  type IntegrationSessionFields,
} from "../../../api/connections.ts";
import { useOnline } from "../../../shell/use-online.ts";
import { AppTokenDialog } from "./app-token-dialog.tsx";
import { ConnectionDetails, EndButton, OfflineAlert } from "./connection-parts.tsx";
import { abilities, connectionErrorKey, type ModuleName } from "./connection-words.ts";

/** A new app reads every module it may be given and does nothing else, as the server's defaults. */
const newAppAbilities: ConnectionAbilities = {
  sendNotifications: false,
  createTasks: false,
  knowWhoIsHome: false,
};

function readModules(app: Connection | undefined): ReadonlySet<IntegrationSessionModule> {
  if (app === undefined) return new Set(integrationSessionModules);
  return new Set(
    integrationSessionModules.filter((key) =>
      app.modules.some((module) => module.key === key && module.permission !== "none"),
    ),
  );
}

interface AppDialogProps {
  /** The app to change; left out, a new one is connected. */
  readonly app?: Connection;
  readonly madeBy?: string | undefined;
  readonly moduleName: ModuleName;
  readonly onClose: () => void;
  /** Asks to end the app, which the section confirms first. */
  readonly onEnd?: () => void;
}

/**
 * Connects an app (an integration session) or changes one: its name, the modules it may read and
 * what else it may do. A token just made takes the form's place until Done; after a new token for
 * an app being changed the form comes back, with what was typed in it.
 */
export function AppDialog({ app, madeBy, moduleName, onClose, onEnd }: AppDialogProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const online = useOnline();
  const nameField = useRef<HTMLInputElement>(null);
  const create = useCreateIntegrationSession();
  const change = useChangeIntegrationSession();
  const replaceToken = useReplaceIntegrationSessionToken();
  const [name, setName] = useState(app?.name ?? "");
  const [reads, setReads] = useState(() => readModules(app));
  const [can, setCan] = useState(app?.abilities ?? newAppAbilities);
  const [checked, setChecked] = useState(false);
  const [made, setMade] = useState<ConnectionWithToken>();

  const nameMissing = name.trim() === "";
  const readsTasks = reads.has("tasks");
  const makingToken = create.isPending || replaceToken.isPending;
  const error = create.error ?? change.error ?? replaceToken.error;

  function forgetErrors() {
    create.reset();
    change.reset();
    replaceToken.reset();
  }

  function close() {
    // A token on its way would be lost with the dialog.
    if (!makingToken) onClose();
  }

  function permissionOn(key: IntegrationSessionModule): IntegrationSessionPermission {
    return reads.has(key) ? "view" : "none";
  }

  function submit() {
    setChecked(true);
    if (nameMissing || makingToken) return;
    forgetErrors();
    const fields: IntegrationSessionFields = {
      name: name.trim(),
      modules: {
        calendar: permissionOn("calendar"),
        "shopping-list": permissionOn("shopping-list"),
        tasks: permissionOn("tasks"),
      },
      abilities: { ...can, createTasks: can.createTasks && readsTasks },
    };
    if (app === undefined) {
      create.mutate(fields, { onSuccess: setMade });
      return;
    }
    change.mutate(
      { connectionId: app.id, fields },
      {
        onSuccess: (changed) => {
          toast.show({
            tone: "success",
            title: t("settings.integrations.apps.saved", { name: changed.name }),
          });
          onClose();
        },
      },
    );
  }

  if (made !== undefined) {
    return (
      <AppTokenDialog
        made={made}
        replaced={app !== undefined}
        onDone={() => {
          if (app === undefined) onClose();
          else setMade(undefined);
        }}
      />
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={app === undefined ? t("settings.integrations.apps.connect") : app.name}
      description={app === undefined ? t("settings.integrations.apps.connectBody") : undefined}
      primary={{
        label:
          app === undefined
            ? t("settings.integrations.apps.make")
            : t("settings.integrations.apps.save"),
        loading: create.isPending || change.isPending,
        disabled: !online || replaceToken.isPending,
      }}
      cancelLabel={t("settings.integrations.cancel")}
      closeLabel={t("settings.integrations.close")}
      destructive={
        onEnd === undefined ? undefined : <EndButton disabled={makingToken} onEnd={onEnd} />
      }
      {...(app === undefined ? { initialFocus: nameField } : {})}
      error={
        !online ? (
          <OfflineAlert />
        ) : error === null ? null : (
          <Alert tone="danger">{t(connectionErrorKey(error))}</Alert>
        )
      }
      onSubmit={submit}
    >
      {app === undefined ? null : <ConnectionDetails connection={app} madeBy={madeBy} />}
      <Field
        label={t("settings.integrations.apps.name")}
        hint={t("settings.integrations.apps.nameHint")}
        error={checked && nameMissing ? t("settings.integrations.apps.nameRequired") : undefined}
      >
        <Input
          ref={nameField}
          autoComplete="off"
          maxLength={CONNECTION_NAME_MAX_LENGTH}
          placeholder={t("settings.integrations.apps.namePlaceholder")}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </Field>
      <ChoiceList
        label={t("settings.integrations.apps.mayRead")}
        hint={t("settings.integrations.apps.mayReadHint")}
      >
        {integrationSessionModules.map((key) => (
          <Checkbox
            key={key}
            className={choiceClasses}
            label={moduleName(key)}
            checked={reads.has(key)}
            onChange={(read) => {
              const next = new Set(reads);
              if (read) next.add(key);
              else next.delete(key);
              setReads(next);
            }}
          />
        ))}
      </ChoiceList>
      <ChoiceList label={t("settings.integrations.apps.mayDo")}>
        {abilities.map((ability) => {
          const needsTasks = ability === "createTasks" && !readsTasks;
          return (
            <Switch
              key={ability}
              className={choiceClasses}
              label={t(`settings.integrations.apps.${ability}`)}
              description={
                needsTasks
                  ? t("settings.integrations.apps.createTasksNeedsTasks")
                  : t(`settings.integrations.apps.${ability}Hint`)
              }
              checked={can[ability] && !needsTasks}
              disabled={needsTasks}
              onChange={(on) => {
                setCan({ ...can, [ability]: on });
              }}
            />
          );
        })}
      </ChoiceList>
      {app === undefined ? null : (
        <div className="flex min-w-0 items-center gap-3 rounded-lg border border-solid border-border px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="type-label text-foreground">
              {t("settings.integrations.apps.token")}
            </span>
            <span className="type-caption text-subtle-foreground">
              {t("settings.integrations.apps.tokenHint")}
            </span>
          </div>
          <Button
            variant="secondary"
            loading={replaceToken.isPending}
            disabled={!online}
            onClick={() => {
              forgetErrors();
              replaceToken.mutate(app.id, { onSuccess: setMade });
            }}
          >
            {t("settings.integrations.apps.newToken")}
          </Button>
        </div>
      )}
    </FormDialog>
  );
}

const choiceClasses = "flex w-full border-b border-solid border-border px-4 py-3 last:border-b-0";

/** Checkboxes or switches in one bordered list, under a label that names the group. */
function ChoiceList({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div
      role="group"
      aria-labelledby={id}
      aria-describedby={hint === undefined ? undefined : hintId}
      className="flex min-w-0 flex-col gap-1.5"
    >
      <span id={id} className="type-label text-foreground">
        {label}
      </span>
      <div className="flex min-w-0 flex-col rounded-lg border border-solid border-border">
        {children}
      </div>
      {hint === undefined ? null : (
        <p id={hintId} className="m-0 type-caption text-subtle-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
