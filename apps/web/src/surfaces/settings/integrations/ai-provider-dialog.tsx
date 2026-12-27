import {
  AI_PROVIDER_ADDRESS_MAX_LENGTH,
  AI_PROVIDER_KEY_MAX_LENGTH,
  AI_PROVIDER_MODEL_MAX_LENGTH,
  aiProviderKinds,
  aiProviderModules,
  problemTypes,
  type AiProvider,
  type AiProviderConnection,
  type AiProviderTest,
} from "@nothomealone/contracts";
import {
  Alert,
  breakpointQueries,
  Button,
  Checkbox,
  Combobox,
  FormDialog,
  Icon,
  IconButton,
  Input,
  PasswordInput,
  RadioGroup,
  useMediaQuery,
  useToast,
} from "@nothomealone/design-system";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useChangeAiProvider, useListAiProviderModels } from "../../../api/ai-provider.ts";
import { problemTypeOf } from "../../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../../shell/password-reveal-labels.ts";
import { useOnline } from "../../../shell/use-online.ts";
import {
  addressOf,
  connectionOf,
  formOf,
  keepsSavedKey,
  type AiProviderForm,
} from "./ai-provider-form.ts";
import { TestOutcome, useConnectionTest } from "./ai-provider-test.tsx";
import {
  aiProviderErrorKey,
  providerName,
  recipientOf,
  useFailureWords,
  type ProviderPlace,
} from "./ai-provider-words.ts";
import { OfflineAlert } from "../../../shell/connections/connection-parts.tsx";

const texts = "settings.integrations.aiProvider";

interface AiProviderDialogProps {
  /** The provider to change; null connects one. */
  readonly provider: AiProvider | null;
  /** Opens at the key, for one that must be replaced. */
  readonly startAtKey?: boolean;
  readonly onClose: () => void;
}

/**
 * Connects an AI provider or changes its connection. One that is on, or is to be, is saved only
 * after its test passes; one that is off is saved as it is, and stays off.
 */
export function AiProviderDialog({ provider, startAtKey = false, onClose }: AiProviderDialogProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const online = useOnline();
  const wide = useMediaQuery(breakpointQueries.md);
  const revealLabels = usePasswordRevealLabels();
  const keyField = useRef<HTMLInputElement>(null);
  const test = useConnectionTest();
  const change = useChangeAiProvider();
  const models = useListAiProviderModels();
  const [form, setForm] = useState(() => formOf(provider));
  const [checked, setChecked] = useState<"nothing" | "connection" | "all">("nothing");

  const staysOff = provider?.on === false;
  const passed = test.result?.passed === true;
  const checkedForm = connectionOf(form, provider);
  const problems =
    checked === "nothing" || checkedForm.connection !== undefined ? {} : checkedForm.problems;
  const model = form.model.trim();
  const isCompatible = form.kind === "openai-compatible";
  const address = addressOf(form);
  const place: ProviderPlace = {
    kind: form.kind,
    address: address ?? null,
    homeNetwork: isCompatible && form.homeNetwork,
  };
  const keyKept = keepsSavedKey(form, provider);
  const keyCleared = provider?.keySet === true && !keyKept && form.key === "";

  function edit(fields: Partial<AiProviderForm>) {
    test.forget();
    change.reset();
    setForm({ ...form, ...fields });
  }

  /** Another connection has other models, so the listed ones go. */
  function editConnection(fields: Partial<AiProviderForm>) {
    models.reset();
    edit(fields);
  }

  /** The connection to test or save, or undefined after showing what is wrong with it. */
  function readForm(): AiProviderTest | undefined {
    setChecked("all");
    return checkedForm.connection === undefined || model === ""
      ? undefined
      : { ...checkedForm.connection, model };
  }

  function save(connection: AiProviderTest) {
    change.mutate(
      {
        ...connection,
        on: !staysOff,
        modules: provider?.modules ?? [...aiProviderModules],
        childrenMayUse: provider?.childrenMayUse ?? false,
      },
      {
        onSuccess: () => {
          const name = providerName({ ...place, model: connection.model });
          toast.show({
            tone: "success",
            title: t(`${texts}.form.${provider === null ? "turnedOn" : "saved"}`, { name }),
          });
          onClose();
        },
        onError: (error) => {
          // The server forgets a passed test in a restart, so it has to pass again.
          if (problemTypeOf(error) === problemTypes.aiProviderNotTested) test.forget();
        },
      },
    );
  }

  function runTest() {
    const connection = readForm();
    if (connection === undefined) return;
    change.reset();
    test.start(connection, () => {
      if (provider?.on === true) save(connection);
    });
  }

  function submit() {
    if (!passed && !staysOff) {
      runTest();
      return;
    }
    const connection = readForm();
    if (connection !== undefined) save(connection);
  }

  const primaryLabel = staysOff
    ? t(`${texts}.form.save`)
    : !passed
      ? t(`${texts}.test`)
      : provider === null
        ? t(`${texts}.form.turnOn`)
        : t(`${texts}.form.save`);

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(`${texts}.form.${provider === null ? "connectTitle" : "changeTitle"}`)}
      description={
        provider === null
          ? t(`${texts}.form.connectHint`)
          : provider.on
            ? t(`${texts}.form.changeOnHint`, { name: providerName(provider) })
            : t(`${texts}.form.changeOffHint`)
      }
      primary={{
        label: primaryLabel,
        loading: test.isRunning || change.isPending,
        disabled: !online,
      }}
      cancelLabel={t("settings.integrations.cancel")}
      closeLabel={t("settings.integrations.close")}
      destructive={
        test.isRunning ? (
          <Button variant="secondary" onClick={test.forget}>
            {t(`${texts}.stop`)}
          </Button>
        ) : passed || staysOff ? (
          <Button variant="secondary" disabled={!online || change.isPending} onClick={runTest}>
            {/* Three buttons with the longer label don't fit a phone. */}
            {t(`${texts}.${passed && wide ? "testAgain" : "test"}`)}
          </Button>
        ) : undefined
      }
      {...(startAtKey ? { initialFocus: keyField } : {})}
      error={
        !online ? (
          <OfflineAlert />
        ) : change.error !== null ? (
          <Alert tone="danger">{t(aiProviderErrorKey(change.error))}</Alert>
        ) : (
          <TestOutcome test={test} place={place} canTurnOn={provider?.on !== true} />
        )
      }
      onSubmit={submit}
    >
      <RadioGroup
        label={t(`${texts}.form.kind`)}
        variant="card"
        direction={wide ? "row" : "column"}
        value={form.kind}
        options={[
          {
            value: "claude",
            label: t(`${texts}.form.claude`),
            description: t(`${texts}.form.claudeHint`),
          },
          {
            value: "openai-compatible",
            label: t(`${texts}.form.openaiCompatible`),
            description: t(`${texts}.form.openaiCompatibleHint`),
          },
        ]}
        onChange={(value) => {
          const kind = aiProviderKinds.find((candidate) => candidate === value);
          if (kind === undefined) return;
          setChecked("nothing");
          // A key or a model of one kind means nothing to the other.
          editConnection({ kind, key: "", model: provider?.kind === kind ? provider.model : "" });
        }}
      />
      {isCompatible ? (
        <>
          <Input
            label={t(`${texts}.form.address`)}
            error={problems.address && t(`${texts}.form.${problems.address}`)}
            type="url"
            autoComplete="off"
            spellCheck={false}
            maxLength={AI_PROVIDER_ADDRESS_MAX_LENGTH}
            placeholder="http://192.168.1.20:11434/v1"
            value={form.address}
            onChange={(event) => {
              editConnection({ address: event.target.value });
            }}
          />
          <Checkbox
            className="flex w-full rounded-lg border border-solid border-border px-4 py-3"
            label={t(`${texts}.form.homeNetwork`)}
            checked={form.homeNetwork}
            onChange={(homeNetwork) => {
              editConnection({ homeNetwork });
            }}
          />
        </>
      ) : null}
      <PasswordInput
        ref={keyField}
        label={t(`${texts}.form.${isCompatible ? "keyOptional" : "key"}`)}
        hint={t(`${texts}.form.${keyKept ? "keySavedHint" : "keyHint"}`)}
        error={
          keyCleared
            ? t(`${texts}.form.keyCleared`)
            : problems.key && t(`${texts}.form.${problems.key}`)
        }
        iconLeft={<Icon name="key-round" size={14} />}
        autoComplete="new-password"
        revealLabels={revealLabels}
        spellCheck={false}
        maxLength={AI_PROVIDER_KEY_MAX_LENGTH}
        placeholder={
          keyKept
            ? "••••••••••••••••••••"
            : !isCompatible
              ? "sk-ant-…"
              : t(`${texts}.form.${keyCleared ? "keyForAddress" : "keyNone"}`)
        }
        value={form.key}
        onChange={(event) => {
          editConnection({ key: event.target.value });
        }}
      />
      <ModelField
        list={models}
        model={form.model}
        error={checked === "all" && model === "" ? t(`${texts}.form.modelRequired`) : undefined}
        connection={checkedForm.connection}
        onChange={(value) => {
          edit({ model: value });
        }}
        onConnectionMissing={() => {
          setChecked("connection");
        }}
      />
      {isCompatible && !form.homeNetwork && typeof address !== "string" ? null : (
        <SentTo place={place} />
      )}
    </FormDialog>
  );
}

interface ModelFieldProps {
  readonly list: ReturnType<typeof useListAiProviderModels>;
  readonly model: string;
  readonly error: string | undefined;
  /** What to ask for its models; undefined while the form's fields don't make a connection. */
  readonly connection: AiProviderConnection | undefined;
  readonly onChange: (model: string) => void;
  readonly onConnectionMissing: () => void;
}

/**
 * The model, typed or chosen from the provider's list. The list is asked for only by its button,
 * as each time counts as a try and sends the key.
 */
function ModelField({
  list,
  model,
  error,
  connection,
  onChange,
  onConnectionMissing,
}: ModelFieldProps) {
  const { t } = useTranslation();
  const online = useOnline();
  const failureWords = useFailureWords();
  const input = useRef<HTMLInputElement>(null);
  const models = list.data?.models ?? [];

  const typed = model.trim().toLowerCase();
  const matching = models.filter(({ id, name }) => `${id} ${name}`.toLowerCase().includes(typed));
  const shown = models.some(({ id }) => id === model) || matching.length === 0 ? models : matching;

  function showModels() {
    if (connection === undefined) {
      onConnectionMissing();
      return;
    }
    if (models.length === 0 && !list.isPending) list.mutate(connection);
    // The list opens at the field's focus.
    input.current?.focus();
  }

  function listProblem(): string | undefined {
    if (list.error !== null) {
      return t(aiProviderErrorKey(list.error));
    }
    if (list.data === undefined || models.length > 0) return undefined;
    if (list.data.failure === null || connection === undefined) return t(`${texts}.form.noModels`);
    const { title } = failureWords(list.data.failure, connection);
    return t(`${texts}.form.modelsFailed`, { problem: title });
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Combobox
        ref={input}
        label={t(`${texts}.form.model`)}
        hint={t(`${texts}.form.modelHint`)}
        error={error}
        maxLength={AI_PROVIDER_MODEL_MAX_LENGTH}
        spellCheck={false}
        className="pr-1"
        value={model}
        options={shown.map(({ id, name }) => ({
          value: id,
          label: name === id ? id : `${name} (${id})`,
        }))}
        loading={list.isPending}
        loadingLabel={t(`${texts}.form.listingModels`)}
        openOnFocus
        suffix={
          <IconButton
            label={t(`${texts}.form.listModels`)}
            icon={<Icon name="chevron-down" size={14} />}
            disabled={!online}
            onClick={showModels}
            className="relative hit-area size-8"
          />
        }
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onSelect={onChange}
      />
      <p role="status" className="m-0 type-caption text-warning-foreground empty:hidden">
        {listProblem()}
      </p>
    </div>
  );
}

/** Who gets the sentences and what is in them, before the provider is turned on. */
function SentTo({ place }: { readonly place: ProviderPlace }) {
  const { t } = useTranslation();
  const recipient = recipientOf(place);
  if (recipient.kind === "operator") {
    return (
      <Alert
        tone="warning"
        live={false}
        title={t(`${texts}.sentTo.elsewhere`, { to: recipient.name })}
      >
        {t(`${texts}.sentTo.operator`)}
      </Alert>
    );
  }
  return (
    <Alert
      tone="info"
      live={false}
      title={
        recipient.kind === "home"
          ? t(`${texts}.sentTo.home`)
          : t(`${texts}.sentTo.elsewhere`, { to: recipient.name })
      }
    >
      {t(`${texts}.sentTo.what`)}
      {recipient.kind === "home" ? null : (
        <>
          {" "}
          <a
            href={recipient.termsUrl}
            target="_blank"
            rel="noreferrer"
            className="relative hit-area text-indicator underline hover:text-foreground"
          >
            {t(`${texts}.sentTo.terms`, { to: recipient.name })}
            <Icon name="external-link" size={14} className="ml-1 inline align-text-bottom" />
          </a>
        </>
      )}
    </Alert>
  );
}
