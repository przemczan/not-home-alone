import type { SsoProvider, SsoProviderKind, SsoProvidersSettings } from "@nothomealone/contracts";
import { Alert, Button, Card, Dialog, Icon, Section, useToast } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRemoveSsoProvider, useSsoProviderSettings } from "../../api/sso.ts";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";
import { SsoProviderChoices } from "./sso-provider-choices.tsx";
import { SsoProviderDialog, type ProviderEditing } from "./sso-provider-dialog.tsx";
import { providerWriteError } from "./sso-provider-errors.ts";
import { SsoProviderList } from "./sso-provider-list.tsx";

interface SsoProvidersGroupProps {
  /** The kind of provider whose add dialog the address opens, from `?add=`. */
  readonly adding: SsoProviderKind | undefined;
}

/**
 * Settings › Sign-in › Sign-in providers: the SSO providers members may sign in with (decision
 * 0002). With none yet, the card offers the three kinds; each is added and changed in a dialog that
 * shows how to set it up and its callback URL. One with linked sign-ins can only be turned off,
 * never removed. Every change needs a recent sign-in.
 */
export function SsoProvidersGroup({ adding }: SsoProvidersGroupProps) {
  const { t } = useTranslation();
  const settings = useSsoProviderSettings();
  if (!settings.isSuccess) {
    return (
      <SettingsLoadState
        title={t("settings.sso.title")}
        description={t("settings.sso.description")}
        query={settings}
        loadFailed={t("settings.sso.loadFailed")}
        rows={3}
      />
    );
  }
  return <SsoProviders settings={settings.data} adding={adding} />;
}

interface SsoProvidersProps {
  readonly settings: SsoProvidersSettings;
  readonly adding: SsoProviderKind | undefined;
}

function SsoProviders({ settings, adding }: SsoProvidersProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<ProviderEditing | undefined>(undefined);
  const [removing, setRemoving] = useState<SsoProvider | undefined>(undefined);
  // The address's `?add=` opens the dialog, as a choice card's link or a bookmark does.
  const shown: ProviderEditing | undefined =
    adding === undefined ? editing : { mode: "add", kind: adding };
  const empty = settings.providers.length === 0;

  function closeDialog() {
    setEditing(undefined);
    // Replaced, so Back doesn't open the dialog again.
    if (adding !== undefined) void navigate({ to: "/settings/sign-in", search: {}, replace: true });
  }

  return (
    <Section
      title={t("settings.sso.title")}
      description={t("settings.sso.description")}
      actions={
        empty ? null : (
          <Button
            variant="secondary"
            iconLeft={<Icon name="plus" size={14} />}
            onClick={() => {
              setEditing({ mode: "add", kind: "google" });
            }}
          >
            {/* "Add" alone below 768px; the name stays "Add provider". */}
            <span className="max-md:sr-only">{t("settings.sso.add")}</span>
            <span aria-hidden="true" className="md:hidden">
              {t("settings.sso.addShort")}
            </span>
          </Button>
        )
      }
    >
      {empty ? (
        <Card>
          <SsoProviderChoices />
        </Card>
      ) : (
        <Card padding="none">
          <SsoProviderList
            providers={settings.providers}
            onEdit={(provider) => {
              setEditing({ mode: "edit", provider });
            }}
          />
        </Card>
      )}
      {shown === undefined ? null : (
        <SsoProviderDialog
          key={shown.mode === "add" ? `${settings.newProviderId}-${shown.kind}` : shown.provider.id}
          editing={shown}
          settings={settings}
          onClose={closeDialog}
          onRemove={(provider) => {
            closeDialog();
            setRemoving(provider);
          }}
        />
      )}
      <RemoveProviderDialog
        provider={removing}
        onClose={() => {
          setRemoving(undefined);
        }}
      />
    </Section>
  );
}

interface RemoveProviderDialogProps {
  /** The provider to remove; the dialog is closed without one. */
  readonly provider: SsoProvider | undefined;
  readonly onClose: () => void;
}

/** Asks before removing a provider; a refusal, such as a sign-in linked since, stays in it. */
function RemoveProviderDialog({ provider, onClose }: RemoveProviderDialogProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const remove = useRemoveSsoProvider();
  const error = providerWriteError(remove.error, t);

  function close() {
    remove.reset();
    onClose();
  }

  return (
    <Dialog
      open={provider !== undefined}
      tone="danger"
      title={t("settings.sso.removeDialog.title", { name: provider?.name ?? "" })}
      description={t("settings.sso.removeDialog.body")}
      closeLabel={t("settings.sso.close")}
      onClose={close}
      actions={
        <>
          <Button variant="secondary" onClick={close}>
            {t("settings.sso.cancel")}
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => {
              if (provider === undefined) return;
              remove.mutate(provider.id, {
                onSuccess: () => {
                  toast.show({
                    tone: "success",
                    title: t("settings.sso.removed", { name: provider.name }),
                  });
                  close();
                },
              });
            }}
          >
            {t("settings.sso.removeDialog.confirm")}
          </Button>
        </>
      }
    >
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
    </Dialog>
  );
}
