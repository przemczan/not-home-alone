import { assistantModules, type AssistantSettings } from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Dialog,
  ErrorState,
  Icon,
  LoadingState,
  Switch,
  Tag,
} from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAssistantSettings, useChangeAssistantSettings } from "../../../api/assistants.ts";
import { useConnections } from "../../../api/connections.ts";
import { OfflineAlert } from "../../../shell/connections/connection-parts.tsx";
import {
  connectionErrorKey,
  type ModuleName,
} from "../../../shell/connections/connection-words.ts";
import { useOnline } from "../../../shell/use-online.ts";

const texts = "settings.integrations.assistants";
const insetClasses = "border-t border-solid border-border px-4 py-3";

interface AssistantSettingsFieldsProps {
  /** Every assistant connected now, which turning them off ends. */
  readonly assistants: readonly { readonly name: string; readonly memberName: string }[];
  readonly moduleName: ModuleName;
}

/** Whether members may connect an assistant, and the modules one may be offered; saved at once. */
export function AssistantSettingsFields({ assistants, moduleName }: AssistantSettingsFieldsProps) {
  const { t } = useTranslation();
  const online = useOnline();
  const modulesLabel = useId();
  const settings = useAssistantSettings();
  const change = useChangeAssistantSettings();
  const connections = useConnections();
  const [turningOff, setTurningOff] = useState(false);

  if (settings.data === undefined) {
    if (!online) return <OfflineAlert />;
    return settings.isError ? (
      <ErrorState
        title={t(`${texts}.loadFailed`)}
        retryLabel={t("settings.states.tryAgain")}
        retrying={settings.isFetching}
        onRetry={() => void settings.refetch()}
      />
    ) : (
      <LoadingState
        label={t("settings.states.loading", { what: t(`${texts}.title`) })}
        rows={1}
        slowMessage={t("settings.states.slow")}
      />
    );
  }

  // While a change is on its way the card shows it, so a second one adds to it.
  const { allowed, modules } = change.isPending ? change.variables : settings.data;

  function save(fields: Partial<AssistantSettings>, onSuccess?: () => void) {
    change.mutate({ allowed, modules, ...fields }, onSuccess === undefined ? {} : { onSuccess });
  }

  /** Members connect assistants without the page hearing of it, so the list is read again first. */
  async function turnOff() {
    change.reset();
    const { data } = await connections.refetch();
    if (data?.connections.some(({ kind }) => kind === "assistant") === true) setTurningOff(true);
    else save({ allowed: false });
  }

  const failure =
    change.error === null ? null : (
      <Alert tone="danger">{t(connectionErrorKey(change.error))}</Alert>
    );

  return (
    <>
      <Switch
        className="px-4 py-3"
        label={t(`${texts}.allow`)}
        description={t(`${texts}.allowHint`)}
        checked={allowed}
        disabled={!online}
        onChange={(next) => {
          if (next) save({ allowed: true });
          else void turnOff();
        }}
      />
      {online ? null : (
        <div className={insetClasses}>
          <OfflineAlert />
        </div>
      )}
      {failure === null || turningOff ? null : <div className={insetClasses}>{failure}</div>}
      {allowed ? (
        <div
          role="group"
          aria-labelledby={modulesLabel}
          className={`flex flex-col gap-2.5 ${insetClasses}`}
        >
          <span id={modulesLabel} className="type-label text-foreground">
            {t(`${texts}.offered`)}
          </span>
          <div className="flex flex-wrap gap-x-2 gap-y-4">
            {assistantModules.map((key) => {
              const selected = modules.includes(key);
              return (
                <Tag
                  key={key}
                  selected={selected}
                  disabled={!online}
                  icon={selected ? <Icon name="check" size={14} /> : undefined}
                  onClick={() => {
                    save({
                      modules: assistantModules.filter((other) =>
                        other === key ? !selected : modules.includes(other),
                      ),
                    });
                  }}
                >
                  {moduleName(key)}
                </Tag>
              );
            })}
          </div>
          <p className="m-0 type-caption text-subtle-foreground">{t(`${texts}.offeredHint`)}</p>
        </div>
      ) : null}
      {turningOff ? (
        <TurnOffDialog
          assistants={assistants}
          pending={change.isPending}
          online={online}
          failure={failure}
          onClose={() => {
            setTurningOff(false);
          }}
          onConfirm={() => {
            save({ allowed: false }, () => {
              setTurningOff(false);
            });
          }}
        />
      ) : null}
    </>
  );
}

/** Asks before turning assistants off, as that ends each one for good; a refusal stays in it. */
function TurnOffDialog({
  assistants,
  pending,
  online,
  failure,
  onClose,
  onConfirm,
}: Pick<AssistantSettingsFieldsProps, "assistants"> & {
  readonly pending: boolean;
  readonly online: boolean;
  readonly failure: ReactNode;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}) {
  const { t, i18n } = useTranslation();
  const count = assistants.length;
  const named = new Intl.ListFormat(i18n.language).format(
    assistants.map(({ name, memberName }) =>
      t(`${texts}.turnOffNamed`, { assistant: name, name: memberName }),
    ),
  );
  return (
    <Dialog
      tone="danger"
      title={t(`${texts}.turnOffTitle`, { count })}
      description={t(`${texts}.turnOffBody`, { count, assistants: named })}
      closeLabel={t("settings.integrations.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("settings.integrations.cancel")}
          </Button>
          <Button variant="danger" loading={pending} disabled={!online} onClick={onConfirm}>
            {t(`${texts}.turnOff`, { count })}
          </Button>
        </>
      }
    >
      {online ? failure : <OfflineAlert />}
    </Dialog>
  );
}
