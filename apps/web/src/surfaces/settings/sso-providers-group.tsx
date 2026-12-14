import {
  problemTypes,
  ssoIssuerSchema,
  ssoProviderKinds,
  ssoProviderNameSchema,
  type AddSsoProvider,
  type ChangeSsoProvider,
  type SsoProvider,
  type SsoProviderKind,
  type SsoProvidersSettings,
} from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  CopyField,
  Dialog,
  Icon,
  Input,
  PasswordInput,
  Select,
  Switch,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useAddSsoProvider,
  useChangeSsoProvider,
  useRemoveSsoProvider,
  useSsoProviderSettings,
} from "../../api/sso.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { SettingsGroup } from "./settings-group.tsx";

/** What a refused change of the providers says, in the `common` namespace. */
function providerWriteError(error: unknown, t: TFunction): string | undefined {
  if (error === null || error === undefined) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.forbidden:
      return t("settings.sso.forbidden");
    case problemTypes.recentSignInRequired:
      return t("settings.sso.confirmNeeded");
    case problemTypes.validationFailed:
      return t("settings.sso.invalid");
    case problemTypes.ssoProviderInUse:
      return t("settings.sso.inUse");
    case problemTypes.ssoIssuerLocked:
      return t("settings.sso.issuerLocked");
    case problemTypes.ssoDiscoveryFailed:
      return t("settings.sso.discoveryFailed");
    default:
      return t(commonErrorKey(error));
  }
}

/** The provider being added, or the one being changed. */
type Editing = { readonly mode: "add" } | { readonly mode: "edit"; readonly provider: SsoProvider };

/**
 * Settings › Sign-in › Providers: the SSO providers members may sign in with (decision 0002). Each
 * is added and changed in a dialog that shows its redirect URI and how to set it up; one with
 * linked sign-ins can only be disabled, never removed. Every change needs a recent sign-in.
 */
export function SsoProvidersGroup() {
  const { t } = useTranslation();
  const toast = useToast();
  const settings = useSsoProviderSettings();
  const change = useChangeSsoProvider();
  const remove = useRemoveSsoProvider();
  const [editing, setEditing] = useState<Editing | undefined>(undefined);
  const [removing, setRemoving] = useState<SsoProvider | undefined>(undefined);

  function closeRemove() {
    setRemoving(undefined);
  }

  function setEnabled(provider: SsoProvider, enabled: boolean) {
    remove.reset();
    change.mutate({
      providerId: provider.id,
      change: { name: provider.name, clientId: provider.clientId, enabled },
    });
  }

  const rowError = providerWriteError(change.error ?? remove.error, t);
  const providers = settings.data?.providers ?? [];

  return (
    <SettingsGroup title={t("settings.sso.title")} description={t("settings.sso.description")}>
      <div className="flex min-w-0 flex-col gap-4">
        {settings.isError ? <Alert tone="danger">{t("settings.sso.loadFailed")}</Alert> : null}
        {settings.isSuccess && providers.length === 0 ? (
          <p className="m-0 type-body text-muted-foreground">{t("settings.sso.none")}</p>
        ) : null}
        {providers.length === 0 ? null : (
          <ul
            aria-label={t("settings.sso.title")}
            className="m-0 flex list-none flex-col rounded-lg border border-solid border-border p-0"
          >
            {providers.map((provider) => (
              <ProviderRow
                key={provider.id}
                provider={provider}
                switching={change.isPending && change.variables.providerId === provider.id}
                onEnabledChange={(enabled) => {
                  setEnabled(provider, enabled);
                }}
                onEdit={() => {
                  change.reset();
                  remove.reset();
                  setEditing({ mode: "edit", provider });
                }}
                onRemove={() => {
                  change.reset();
                  remove.reset();
                  setRemoving(provider);
                }}
              />
            ))}
          </ul>
        )}
        {rowError === undefined || editing !== undefined ? null : (
          <Alert tone="danger">{rowError}</Alert>
        )}
        {settings.isSuccess ? (
          <div>
            <Button
              variant="secondary"
              iconLeft={<Icon name="plus" size={14} />}
              onClick={() => {
                change.reset();
                remove.reset();
                setEditing({ mode: "add" });
              }}
            >
              {t("settings.sso.add")}
            </Button>
          </div>
        ) : null}
      </div>
      {settings.isSuccess && editing !== undefined ? (
        <ProviderDialog
          key={editing.mode === "add" ? settings.data.newProviderId : editing.provider.id}
          editing={editing}
          settings={settings.data}
          onClose={() => {
            setEditing(undefined);
          }}
        />
      ) : null}
      <Dialog
        open={removing !== undefined}
        tone="danger"
        title={t("settings.sso.removeDialog.title", { name: removing?.name ?? "" })}
        description={t("settings.sso.removeDialog.body")}
        closeLabel={t("settings.sso.close")}
        onClose={closeRemove}
        actions={
          <>
            <Button variant="secondary" onClick={closeRemove}>
              {t("settings.sso.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => {
                if (removing === undefined) return;
                remove.mutate(removing.id, {
                  onSuccess: () => {
                    toast.show({ tone: "success", title: t("settings.sso.removed") });
                  },
                  onSettled: closeRemove,
                });
              }}
            >
              {t("settings.sso.removeDialog.confirm")}
            </Button>
          </>
        }
      />
    </SettingsGroup>
  );
}

interface ProviderRowProps {
  readonly provider: SsoProvider;
  /** Whether its enabled switch is being saved. */
  readonly switching: boolean;
  readonly onEnabledChange: (enabled: boolean) => void;
  readonly onEdit: () => void;
  readonly onRemove: () => void;
}

function ProviderRow({ provider, switching, onEnabledChange, onEdit, onRemove }: ProviderRowProps) {
  const { t } = useTranslation();
  const inUseId = useId();
  const inUse = provider.linkCount > 0;
  return (
    <li className="flex min-w-0 flex-col gap-2 border-b border-solid border-border px-4 py-3 last:border-b-0">
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <span className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="type-body font-semibold break-words text-foreground">
              {provider.name}
            </span>
            <Badge size="sm">{t(`settings.sso.kinds.${provider.kind}`)}</Badge>
          </span>
          <span className="type-body-sm text-subtle-foreground">
            {t("settings.sso.linkCount", { count: provider.linkCount })}
          </span>
        </span>
        <Switch
          checked={provider.enabled}
          disabled={switching}
          aria-label={t("settings.sso.enabledNamed", { name: provider.name })}
          onChange={onEnabledChange}
        />
        <Button
          variant="secondary"
          aria-label={t("settings.sso.editNamed", { name: provider.name })}
          onClick={onEdit}
        >
          {t("settings.sso.edit")}
        </Button>
        <Button
          variant="danger-ghost"
          disabled={inUse}
          aria-describedby={inUse ? inUseId : undefined}
          aria-label={t("settings.sso.removeNamed", { name: provider.name })}
          onClick={onRemove}
        >
          {t("settings.sso.remove")}
        </Button>
      </div>
      {inUse ? (
        <p id={inUseId} className="m-0 type-body-sm break-words text-subtle-foreground">
          {t("settings.sso.inUse")}
        </p>
      ) : null}
    </li>
  );
}

/** The name a new provider of the kind starts with; a generic one's is the admin's to give. */
function defaultNameOf(kind: SsoProviderKind, t: TFunction): string {
  return kind === "oidc" ? "" : t(`settings.sso.kinds.${kind}`);
}

/**
 * Whether the text is an issuer. Parsed first, as the schema's own check throws on what isn't a
 * URL at all, such as an empty field.
 */
function isIssuer(text: string): boolean {
  return URL.canParse(text) && ssoIssuerSchema.safeParse(text).success;
}

function kindOf(value: string): SsoProviderKind {
  return ssoProviderKinds.find((kind) => kind === value) ?? "google";
}

interface ProviderDialogProps {
  readonly editing: Editing;
  readonly settings: SsoProvidersSettings;
  readonly onClose: () => void;
}

/**
 * Adds a provider or changes one: its kind (fixed once added), name, a generic one's issuer, the
 * client ID and the write-only client secret, which an empty field keeps as it is.
 */
function ProviderDialog({ editing, settings, onClose }: ProviderDialogProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const formId = useId();
  const revealLabels = usePasswordRevealLabels();
  const add = useAddSsoProvider();
  const change = useChangeSsoProvider();
  const provider = editing.mode === "edit" ? editing.provider : undefined;
  const [kind, setKind] = useState<SsoProviderKind>(provider?.kind ?? "google");
  const [name, setName] = useState(() => provider?.name ?? defaultNameOf("google", t));
  const [issuer, setIssuer] = useState(provider?.kind === "oidc" ? provider.issuer : "");
  const [clientId, setClientId] = useState(provider?.clientId ?? "");
  const [clientSecret, setClientSecret] = useState("");
  const [enabled, setEnabled] = useState(provider?.enabled ?? true);
  const [checked, setChecked] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const save = provider === undefined ? add : change;

  const nameValid = ssoProviderNameSchema.safeParse(name).success;
  const issuerValid = kind !== "oidc" || isIssuer(issuer.trim());
  const clientIdValid = clientId.trim() !== "";
  // The stored secret stays when the field is left empty.
  const clientSecretValid = provider !== undefined || clientSecret !== "";
  // A generic provider with linked sign-ins keeps its issuer, as the server says too.
  const issuerLocked = provider !== undefined && provider.linkCount > 0;
  const redirectUri = provider?.redirectUri ?? settings.newRedirectUri;

  function edit<T>(setValue: (value: T) => void, value: T) {
    setValue(value);
    add.reset();
    change.reset();
  }

  function changeKind(next: SsoProviderKind) {
    // A name the admin didn't type follows the kind.
    if (name === defaultNameOf(kind, t)) setName(defaultNameOf(next, t));
    edit(setKind, next);
  }

  function done(words: string) {
    toast.show({ tone: "success", title: words });
    onClose();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    if (!nameValid || !issuerValid || !clientIdValid || !clientSecretValid) return;
    const fields = { name: name.trim(), clientId: clientId.trim(), enabled };
    if (provider === undefined) {
      const id = settings.newProviderId;
      const body: AddSsoProvider =
        kind === "oidc"
          ? { id, kind, ...fields, issuer: issuer.trim(), clientSecret }
          : { id, kind, ...fields, clientSecret };
      add.mutate(body, {
        onSuccess: () => {
          done(t("settings.sso.added"));
        },
      });
      return;
    }
    const body: ChangeSsoProvider = {
      ...fields,
      ...(clientSecret === "" ? {} : { clientSecret }),
      ...(kind === "oidc" && issuer.trim() !== provider.issuer ? { issuer: issuer.trim() } : {}),
    };
    change.mutate(
      { providerId: provider.id, change: body },
      {
        onSuccess: () => {
          done(t("settings.sso.saved"));
        },
      },
    );
  }

  const errorType = problemTypeOf(save.error);
  const issuerError =
    checked && !issuerValid
      ? t("settings.sso.fields.issuerInvalid")
      : errorType === problemTypes.ssoDiscoveryFailed || errorType === problemTypes.ssoIssuerLocked
        ? providerWriteError(save.error, t)
        : undefined;
  const formError =
    errorType === problemTypes.ssoDiscoveryFailed || errorType === problemTypes.ssoIssuerLocked
      ? undefined
      : providerWriteError(save.error, t);

  return (
    <Dialog
      open
      width={560}
      title={
        provider === undefined
          ? t("settings.sso.addTitle")
          : t("settings.sso.editTitle", { name: provider.name })
      }
      closeLabel={t("settings.sso.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("settings.sso.cancel")}
          </Button>
          <Button type="submit" form={formId} loading={save.isPending}>
            {provider === undefined ? t("settings.sso.add") : t("settings.sso.save")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
        <Select
          label={t("settings.sso.fields.kind")}
          value={kind}
          disabled={provider !== undefined}
          options={ssoProviderKinds.map((value) => ({
            value,
            label: t(`settings.sso.kinds.${value}`),
          }))}
          onChange={(value) => {
            changeKind(kindOf(value));
          }}
          {...(provider === undefined ? {} : { hint: t("settings.sso.fields.kindFixed") })}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="m-0 type-label text-foreground">{t("settings.sso.steps.title")}</h3>
          <ol className="m-0 flex flex-col gap-1 pl-5 type-body-sm text-muted-foreground">
            {(["1", "2", "3"] as const).map((step) => (
              <li key={step} className="break-words">
                {t(`settings.sso.steps.${kind}.${step}`)}
              </li>
            ))}
          </ol>
        </div>
        <CopyField
          label={t("settings.sso.fields.redirectUri")}
          value={redirectUri}
          onCopy={(outcome) => {
            setCopyFailed(outcome === "failed");
          }}
          messages={{
            copy: () => t("settings.sso.copyRedirectUri"),
            copied: t("settings.sso.copied"),
            failed: null,
          }}
        />
        {copyFailed ? <Alert tone="danger">{t("settings.sso.copyFailed")}</Alert> : null}
        <Input
          label={t("settings.sso.fields.name")}
          autoComplete="off"
          value={name}
          onChange={(event) => {
            edit(setName, event.target.value);
          }}
          hint={t("settings.sso.fields.nameHint")}
          error={checked && !nameValid ? t("settings.sso.fields.nameInvalid") : undefined}
        />
        {kind === "oidc" ? (
          <Input
            label={t("settings.sso.fields.issuer")}
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={issuer}
            disabled={issuerLocked}
            onChange={(event) => {
              edit(setIssuer, event.target.value);
            }}
            hint={
              issuerLocked ? t("settings.sso.issuerLocked") : t("settings.sso.fields.issuerHint")
            }
            error={issuerError}
          />
        ) : null}
        <Input
          label={t("settings.sso.fields.clientId")}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={clientId}
          onChange={(event) => {
            edit(setClientId, event.target.value);
          }}
          error={checked && !clientIdValid ? t("settings.sso.fields.clientIdRequired") : undefined}
        />
        <PasswordInput
          label={t("settings.sso.fields.clientSecret")}
          autoComplete="off"
          revealLabels={revealLabels}
          value={clientSecret}
          onChange={(event) => {
            edit(setClientSecret, event.target.value);
          }}
          hint={
            provider?.clientSecretSet === true
              ? t("settings.sso.fields.clientSecretSet")
              : t("settings.sso.fields.clientSecretHint")
          }
          error={
            checked && !clientSecretValid
              ? t("settings.sso.fields.clientSecretRequired")
              : undefined
          }
        />
        <Switch
          label={t("settings.sso.fields.enabled")}
          description={t("settings.sso.fields.enabledHint")}
          checked={enabled}
          onChange={(value) => {
            edit(setEnabled, value);
          }}
        />
        {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
      </form>
    </Dialog>
  );
}
