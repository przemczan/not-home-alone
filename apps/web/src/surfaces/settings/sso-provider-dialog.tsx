import {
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
  Button,
  CopyField,
  Field,
  FieldGroup,
  FormDialog,
  Icon,
  Input,
  PasswordInput,
  RadioGroup,
  Switch,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAddSsoProvider, useChangeSsoProvider } from "../../api/sso.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { isIssuerError, issuerWriteError, providerWriteError } from "./sso-provider-errors.ts";
import { SsoProviderLogo } from "./sso-provider-logo.tsx";

/** The provider being added, of the kind chosen first, or the one being changed. */
export type ProviderEditing =
  | { readonly mode: "add"; readonly kind: SsoProviderKind }
  | { readonly mode: "edit"; readonly provider: SsoProvider };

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

interface SsoProviderDialogProps {
  readonly editing: ProviderEditing;
  readonly settings: SsoProvidersSettings;
  /** Closes the dialog, saved or not. */
  readonly onClose: () => void;
  /** Asks to remove the provider being changed, which the page confirms first. */
  readonly onRemove: (provider: SsoProvider) => void;
}

/**
 * Adds a provider or changes one, in the order the admin works: its kind (fixed once added), how
 * to set it up at the provider with the callback URL to paste there, then its details (name, a
 * generic one's issuer, the client ID and the write-only client secret, which an empty field keeps
 * as it is) and whether it is enabled. A provider with no linked sign-ins can be removed here too.
 */
export function SsoProviderDialog({
  editing,
  settings,
  onClose,
  onRemove,
}: SsoProviderDialogProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const revealLabels = usePasswordRevealLabels();
  const inUseId = useId();
  const add = useAddSsoProvider();
  const change = useChangeSsoProvider();
  const provider = editing.mode === "edit" ? editing.provider : undefined;
  const firstKind = editing.mode === "edit" ? editing.provider.kind : editing.kind;
  const [kind, setKind] = useState<SsoProviderKind>(firstKind);
  const [name, setName] = useState(() => provider?.name ?? defaultNameOf(firstKind, t));
  const [issuer, setIssuer] = useState(provider?.kind === "oidc" ? provider.issuer : "");
  const [clientId, setClientId] = useState(provider?.clientId ?? "");
  const [clientSecret, setClientSecret] = useState("");
  const [enabled, setEnabled] = useState(provider?.enabled ?? true);
  const [checked, setChecked] = useState(false);
  const save = provider === undefined ? add : change;

  const nameValid = ssoProviderNameSchema.safeParse(name).success;
  const issuerValid = kind !== "oidc" || isIssuer(issuer.trim());
  const clientIdValid = clientId.trim() !== "";
  // The stored secret stays when the field is left empty.
  const clientSecretValid = provider !== undefined || clientSecret !== "";
  // A provider with linked sign-ins keeps its issuer, as the server says too.
  const issuerLocked = provider !== undefined && provider.linkCount > 0;
  // The URL belongs to the provider's id, which a kind change keeps.
  const redirectUri = provider?.redirectUri ?? settings.newRedirectUri;

  // An edit clears the last save's error, so it never stands beside values not yet saved.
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

  function submit() {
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
          done(t("settings.sso.added", { name: fields.name }));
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
          done(t("settings.sso.saved", { name: fields.name }));
        },
      },
    );
  }

  const issuerError =
    checked && !issuerValid
      ? t("settings.sso.fields.issuerInvalid")
      : issuerWriteError(save.error, issuer, t);
  const formError = isIssuerError(save.error) ? undefined : providerWriteError(save.error, t);

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        provider === undefined
          ? t("settings.sso.addTitle")
          : t("settings.sso.editTitle", { name: provider.name })
      }
      primary={{
        label: provider === undefined ? t("settings.sso.add") : t("settings.sso.save"),
        loading: save.isPending,
      }}
      cancelLabel={t("settings.sso.cancel")}
      closeLabel={t("settings.sso.close")}
      destructive={
        provider === undefined ? undefined : (
          <RemoveButton provider={provider} inUseId={inUseId} onRemove={onRemove} />
        )
      }
      error={formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
      onSubmit={submit}
    >
      <FieldGroup legend={t("settings.sso.groups.provider")}>
        {provider === undefined ? (
          <KindPicker kind={kind} onChange={changeKind} />
        ) : (
          <FixedKind kind={kind} />
        )}
      </FieldGroup>
      <SetUpSteps kind={kind} redirectUri={redirectUri} />
      <FieldGroup legend={t("settings.sso.groups.details")}>
        <Field
          label={t("settings.sso.fields.name")}
          hint={
            name.trim() === ""
              ? t("settings.sso.fields.nameHintEmpty")
              : t("settings.sso.fields.nameHint", { name: name.trim() })
          }
          error={checked && !nameValid ? t("settings.sso.fields.nameInvalid") : undefined}
        >
          <Input
            autoComplete="off"
            value={name}
            onChange={(event) => {
              edit(setName, event.target.value);
            }}
          />
        </Field>
        {kind === "oidc" ? (
          <Field
            label={t("settings.sso.fields.issuer")}
            hint={
              issuerLocked ? t("settings.sso.issuerLocked") : t("settings.sso.fields.issuerHint")
            }
            error={issuerError}
          >
            <Input
              type="url"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={t("settings.sso.fields.issuerPlaceholder")}
              iconLeft={issuerLocked ? <Icon name="lock" size={14} /> : undefined}
              value={issuer}
              disabled={issuerLocked}
              onChange={(event) => {
                edit(setIssuer, event.target.value);
              }}
            />
          </Field>
        ) : null}
        <Field
          label={t("settings.sso.fields.clientId")}
          error={checked && !clientIdValid ? t("settings.sso.fields.clientIdRequired") : undefined}
        >
          <Input
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={clientId}
            onChange={(event) => {
              edit(setClientId, event.target.value);
            }}
          />
        </Field>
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
      </FieldGroup>
      <div className="mt-2 border-t border-solid border-border pt-5">
        <Switch
          label={t("settings.sso.fields.enabled")}
          description={t("settings.sso.fields.enabledHint")}
          checked={enabled}
          onChange={(value) => {
            edit(setEnabled, value);
          }}
        />
      </div>
      {provider !== undefined && provider.linkCount > 0 ? (
        <InUseLine id={inUseId} count={provider.linkCount} />
      ) : null}
    </FormDialog>
  );
}

/** The kinds as three radio options, each with its logo. */
function KindPicker({
  kind,
  onChange,
}: {
  readonly kind: SsoProviderKind;
  readonly onChange: (kind: SsoProviderKind) => void;
}) {
  const { t } = useTranslation();
  return (
    <RadioGroup
      aria-label={t("settings.sso.groups.provider")}
      direction="row"
      value={kind}
      onChange={(value) => {
        onChange(kindOf(value));
      }}
      options={ssoProviderKinds.map((value) => ({
        value,
        label: (
          <span className="inline-flex items-center gap-2">
            <SsoProviderLogo kind={value} size="sm" />
            {t(`settings.sso.kinds.${value}`)}
          </span>
        ),
      }))}
    />
  );
}

/** A provider's kind once added, which can't change. */
function FixedKind({ kind }: { readonly kind: SsoProviderKind }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <SsoProviderLogo kind={kind} />
      <span className="flex min-w-0 flex-col">
        <span className="type-label text-foreground">{t(`settings.sso.kinds.${kind}`)}</span>
        <span className="type-caption text-subtle-foreground">
          {t("settings.sso.fields.kindFixed")}
        </span>
      </span>
    </div>
  );
}

/** How to set the kind up at the provider, and the callback URL to paste there. */
function SetUpSteps({
  kind,
  redirectUri,
}: {
  readonly kind: SsoProviderKind;
  readonly redirectUri: string;
}) {
  const { t } = useTranslation();
  const [copyFailed, setCopyFailed] = useState(false);
  return (
    <FieldGroup
      legend={
        kind === "oidc"
          ? t("settings.sso.groups.setUp")
          : t("settings.sso.groups.setUpAt", { kind: t(`settings.sso.kinds.${kind}`) })
      }
    >
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {(["1", "2", "3"] as const).map((step) => (
          <li key={step} className="flex gap-3 type-body-sm break-words text-muted-foreground">
            {/* The list numbers the steps already; the badge only draws it. */}
            <span
              aria-hidden="true"
              className="grid size-5.5 flex-none place-items-center rounded-full bg-muted type-caption font-semibold text-foreground"
            >
              {step}
            </span>
            <span className="min-w-0">{t(`settings.sso.steps.${kind}.${step}`)}</span>
          </li>
        ))}
      </ol>
      {kind === "oidc" ? (
        <p className="m-0 flex gap-2 rounded-md bg-muted px-3 py-2 type-body-sm text-muted-foreground">
          <Icon name="info" size={16} className="mt-0.5 flex-none" />
          <span className="min-w-0">{t("settings.sso.steps.oidcZitadel")}</span>
        </p>
      ) : null}
      <div className="flex min-w-0 flex-col gap-1.5">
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
        <p className="m-0 type-caption text-subtle-foreground">
          {t("settings.sso.fields.redirectUriHint")}
        </p>
      </div>
      {copyFailed ? <Alert tone="danger">{t("settings.sso.copyFailed")}</Alert> : null}
    </FieldGroup>
  );
}

/** Why a provider with linked sign-ins can't be removed, above the dialog's footer. */
function InUseLine({ id, count }: { readonly id: string; readonly count: number }) {
  const { t } = useTranslation();
  return (
    <p id={id} className="m-0 flex gap-2 type-body-sm break-words text-subtle-foreground">
      <Icon name="info" size={16} className="mt-0.5 flex-none" />
      <span className="min-w-0">{t("settings.sso.inUseRemove", { count })}</span>
    </p>
  );
}

/** Remove, on the far left of the footer; turned off while sign-ins are linked to the provider. */
function RemoveButton({
  provider,
  inUseId,
  onRemove,
}: {
  readonly provider: SsoProvider;
  /** The id of the line saying why it is turned off. */
  readonly inUseId: string;
  readonly onRemove: (provider: SsoProvider) => void;
}) {
  const { t } = useTranslation();
  const inUse = provider.linkCount > 0;
  return (
    <Button
      variant="danger-ghost"
      disabled={inUse}
      aria-describedby={inUse ? inUseId : undefined}
      onClick={() => {
        onRemove(provider);
      }}
    >
      {t("settings.sso.remove")}
    </Button>
  );
}
