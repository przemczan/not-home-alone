import {
  aiProviderModules,
  type AiProvider,
  type AiProviderAdminReason,
  type AiProviderChange,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  Icon,
  LoadingState,
  Section,
  Switch,
  Tag,
  useToast,
} from "@nothomealone/design-system";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useAiProvider,
  useChangeAiProvider,
  useRemoveAiProvider,
} from "../../../api/ai-provider.ts";
import { useOnline } from "../../../shell/use-online.ts";
import { AiProviderDialog } from "./ai-provider-dialog.tsx";
import { TestOutcome, useConnectionTest } from "./ai-provider-test.tsx";
import {
  aiProviderErrorKey,
  providerName,
  recipientOf,
  useFormatSince,
} from "./ai-provider-words.ts";
import { ConnectionTile, OfflineAlert } from "../../../shell/connections/connection-parts.tsx";
import type { ModuleName } from "../../../shell/connections/connection-words.ts";

const texts = "settings.integrations.aiProvider";

/** What the section's dialog is about: connecting or changing a provider, or removing it. */
type Shown =
  | {
      readonly kind: "connection";
      readonly provider: AiProvider | null;
      readonly startAtKey?: boolean;
    }
  | { readonly kind: "remove"; readonly name: string };

/** The family's AI provider, for "Just say it": connected, tested, switched and removed here. */
export function AiProviderSection({ moduleName }: { readonly moduleName: ModuleName }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<Shown>();
  const title = t(`${texts}.title`);

  function close() {
    setShown(undefined);
  }

  return (
    <Section title={title}>
      <AiProviderContent title={title} moduleName={moduleName} onShow={setShown} />
      {shown?.kind === "connection" ? (
        <AiProviderDialog
          provider={shown.provider}
          startAtKey={shown.startAtKey ?? false}
          onClose={close}
        />
      ) : null}
      {shown?.kind === "remove" ? <RemoveProviderDialog name={shown.name} onClose={close} /> : null}
    </Section>
  );
}

function AiProviderContent({
  title,
  moduleName,
  onShow,
}: {
  readonly title: string;
  readonly moduleName: ModuleName;
  readonly onShow: (shown: Shown) => void;
}) {
  const { t } = useTranslation();
  const online = useOnline();
  const settings = useAiProvider();
  if (settings.data !== undefined) {
    const { provider } = settings.data;
    return provider === null ? (
      <NoProvider
        onConnect={() => {
          onShow({ kind: "connection", provider: null });
        }}
      />
    ) : (
      <ConnectedProvider provider={provider} moduleName={moduleName} onShow={onShow} />
    );
  }
  if (!online) return <OfflineAlert />;
  if (settings.isError) {
    return (
      <Alert
        tone="danger"
        title={t(`${texts}.loadFailed`)}
        action={
          <Button
            variant="secondary"
            iconLeft={<Icon name="refresh-cw" size={14} />}
            loading={settings.isFetching}
            onClick={() => void settings.refetch()}
          >
            {t("settings.states.tryAgain")}
          </Button>
        }
      />
    );
  }
  return (
    <Card>
      <LoadingState
        label={t("settings.states.loading", { what: title })}
        rows={2}
        slowMessage={t("settings.states.slow")}
      />
    </Card>
  );
}

/** The card's first row: what is connected, or that nothing is, and what can be done about it. */
function ProviderRow({
  title,
  text,
  children,
}: {
  readonly title: string;
  readonly text: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3.5 px-4 py-4">
      <ConnectionTile icon="cpu" />
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
        <h3 className="m-0 type-card-title text-foreground">{title}</h3>
        <p className="m-0 type-body-sm wrap-anywhere text-subtle-foreground">{text}</p>
      </div>
      <div className="flex flex-none gap-2">{children}</div>
    </div>
  );
}

function NoProvider({ onConnect }: { readonly onConnect: () => void }) {
  const { t } = useTranslation();
  return (
    <Card padding="none">
      <ProviderRow title={t(`${texts}.empty`)} text={t(`${texts}.emptyBody`)}>
        <Button variant="secondary" onClick={onConnect}>
          {t(`${texts}.connect`)}
        </Button>
      </ProviderRow>
    </Card>
  );
}

const insetClasses = "border-t border-solid border-border px-4 py-3";

function ConnectedProvider({
  provider,
  moduleName,
  onShow,
}: {
  readonly provider: AiProvider;
  readonly moduleName: ModuleName;
  readonly onShow: (shown: Shown) => void;
}) {
  const { t } = useTranslation();
  const online = useOnline();
  const modulesLabel = useId();
  const test = useConnectionTest();
  const change = useChangeAiProvider();

  const { kind, address, homeNetwork, model, needsAdmin } = provider;
  const recipient = recipientOf(provider);
  // While a change is on its way the card shows it, so a second one adds to it.
  const { on, modules, childrenMayUse } = change.isPending ? change.variables : provider;

  function use(fields: Partial<Pick<AiProviderChange, "on" | "modules" | "childrenMayUse">>) {
    change.mutate({ kind, address, homeNetwork, model, on, modules, childrenMayUse, ...fields });
  }

  function openChange(startAtKey: boolean) {
    // What was tested may not be what the dialog leaves behind.
    test.forget();
    change.reset();
    onShow({ kind: "connection", provider, startAtKey });
  }

  const outcome =
    test.isRunning || test.error !== null || test.result !== undefined ? (
      <TestOutcome test={test} place={provider} canTurnOn={!on} />
    ) : null;

  return (
    <Card padding="none">
      <ProviderRow
        title={t(`${texts}.form.${kind === "claude" ? "claude" : "openaiCompatible"}`)}
        text={
          recipient.kind === "home"
            ? t(`${texts}.summary.home`, { model })
            : t(`${texts}.summary.goesTo`, { model, to: recipient.name })
        }
      >
        <Button
          variant="secondary"
          disabled={!online}
          onClick={() => {
            if (test.isRunning) {
              test.forget();
              return;
            }
            // A refusal to turn it on before a test is answered by this one.
            if (change.isError) change.reset();
            test.start({ kind, address, homeNetwork, model });
          }}
        >
          {t(`${texts}.${test.isRunning ? "stop" : "test"}`)}
        </Button>
        <Button
          variant="secondary"
          disabled={!online}
          onClick={() => {
            openChange(false);
          }}
        >
          {t(`${texts}.change`)}
        </Button>
      </ProviderRow>
      {outcome === null ? null : <div className={insetClasses}>{outcome}</div>}
      {needsAdmin === null ? null : (
        <div className={insetClasses}>
          <NeedsAdminAlert
            name={providerName(provider)}
            needsAdmin={needsAdmin}
            onChangeKey={() => {
              openChange(true);
            }}
          />
        </div>
      )}
      {online ? null : (
        <div className={insetClasses}>
          <OfflineAlert />
        </div>
      )}
      {change.error === null ? null : (
        <div className={insetClasses}>
          <Alert tone="danger">{t(aiProviderErrorKey(change.error))}</Alert>
        </div>
      )}
      <Switch
        className={insetClasses}
        label={t(`${texts}.on`)}
        description={t(`${texts}.onHint`)}
        checked={on}
        disabled={!online}
        onChange={(next) => {
          use({ on: next });
        }}
      />
      {on ? (
        <>
          <Switch
            className={insetClasses}
            label={t(`${texts}.childrenMayUse`)}
            description={t(`${texts}.childrenMayUse${childrenMayUse ? "On" : "Off"}`)}
            checked={childrenMayUse}
            disabled={!online}
            onChange={(next) => {
              use({ childrenMayUse: next });
            }}
          />
          <div
            role="group"
            aria-labelledby={modulesLabel}
            className={`flex flex-col gap-2.5 ${insetClasses}`}
          >
            <span id={modulesLabel} className="type-label text-foreground">
              {t(`${texts}.modules`)}
            </span>
            <div className="flex flex-wrap gap-x-2 gap-y-4">
              {aiProviderModules.map((key) => {
                const selected = modules.includes(key);
                return (
                  <Tag
                    key={key}
                    selected={selected}
                    disabled={!online}
                    icon={selected ? <Icon name="check" size={14} /> : undefined}
                    onClick={() => {
                      use({
                        modules: aiProviderModules.filter((other) =>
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
          </div>
        </>
      ) : (
        <div className={insetClasses}>
          <Button
            variant="danger-ghost"
            iconLeft={<Icon name="trash-2" size={14} />}
            disabled={!online}
            onClick={() => {
              onShow({ kind: "remove", name: providerName(provider) });
            }}
          >
            {t(`${texts}.remove`)}
          </Button>
        </div>
      )}
    </Card>
  );
}

/** What an admin does about each reason, the end of its text's key under `needsAdmin`. */
const adviceFor = {
  "address-not-allowed": "change",
  "key-refused": "changeKey",
  "key-unreadable": "changeKey",
  "no-credit": "addCredit",
  "not-found": "change",
  "request-refused": "checkAccount",
} as const satisfies Record<AiProviderAdminReason, string>;

function NeedsAdminAlert({
  name,
  needsAdmin: { reason, since },
  onChangeKey,
}: {
  readonly name: string;
  readonly needsAdmin: NonNullable<AiProvider["needsAdmin"]>;
  readonly onChangeKey: () => void;
}) {
  const { t } = useTranslation();
  const formatSince = useFormatSince();
  const advice = adviceFor[reason];
  return (
    <Alert
      tone="danger"
      live={false}
      title={t(`${texts}.needsAdmin.${reason}`, { name, since: formatSince(since) })}
      action={
        advice === "changeKey" ? (
          <Button variant="secondary" onClick={onChangeKey}>
            {t(`${texts}.changeKey`)}
          </Button>
        ) : undefined
      }
    >
      {t(`${texts}.needsAdmin.${advice}`)}
    </Alert>
  );
}

/** Asks before removing the provider, as its key is deleted with it; a refusal stays in it. */
function RemoveProviderDialog({
  name,
  onClose,
}: {
  readonly name: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const online = useOnline();
  const remove = useRemoveAiProvider();
  return (
    <Dialog
      tone="danger"
      title={t(`${texts}.removeTitle`, { name })}
      description={t(`${texts}.removeBody`)}
      closeLabel={t("settings.integrations.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("settings.integrations.cancel")}
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            disabled={!online}
            onClick={() => {
              remove.mutate(undefined, {
                onSuccess: () => {
                  toast.show({ tone: "success", title: t(`${texts}.removed`, { name }) });
                  onClose();
                },
              });
            }}
          >
            {t(`${texts}.remove`)}
          </Button>
        </>
      }
    >
      {!online ? (
        <OfflineAlert />
      ) : remove.error === null ? null : (
        <Alert tone="danger">{t(aiProviderErrorKey(remove.error))}</Alert>
      )}
    </Dialog>
  );
}
