import {
  PASSKEY_NAME_MAX_LENGTH,
  passkeyNameSchema,
  problemTypes,
  type SecondFactor,
  type SignInMethods,
} from "@nothomealone/contracts";
import { Alert, Button, Card, Dialog, Icon, Input, useToast } from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { passkeysSupported } from "../../../api/passkey-ceremony.ts";
import {
  useAddPasskey,
  useRemoveSecondFactor,
  useRenamePasskey,
} from "../../../api/sign-in-methods.ts";
import { problemTypeOf } from "../../../shell/errors.ts";
import { RecoveryCodes } from "../../../shell/second-factor/recovery-codes.tsx";
import { momentFormatter, writeErrorOf } from "./write-error.ts";

/** The member's passkeys, oldest first, as their ways of signing in list them. */
export function passkeysOf(methods: SignInMethods): SecondFactor[] {
  return methods.methods.flatMap((method) => (method.kind === "passkey" ? [method.passkey] : []));
}

/**
 * The member's passkeys: add one the browser makes now, under a name, or rename or remove one. A
 * passkey signs in alone, and answers the second step when signing in asks for one. An admin's
 * first one also brings their recovery codes, shown only this once.
 */
export function PasskeysSection({ methods }: { readonly methods: SignInMethods }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const headingId = useId();
  const keptId = useId();
  const removeSecondFactor = useRemoveSecondFactor();
  const [supported] = useState(passkeysSupported);
  const [adding, setAdding] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<readonly string[] | undefined>(undefined);
  const [renaming, setRenaming] = useState<SecondFactor | undefined>(undefined);
  const [removing, setRemoving] = useState<SecondFactor | undefined>(undefined);
  const passkeys = passkeysOf(methods);
  const apps = methods.secondFactors.filter((secondFactor) => secondFactor.kind === "totp");
  // Its last way of signing in can't go, nor an admin's last second factor; the server says so too.
  const onlyMethod = methods.methods.length === 1;
  const lastForAdmin = methods.secondFactorRequired && passkeys.length + apps.length === 1;
  const kept = onlyMethod || lastForAdmin;

  function closeRemove() {
    setRemoving(undefined);
  }

  const removeError =
    removeSecondFactor.error === null
      ? undefined
      : problemTypeOf(removeSecondFactor.error) === problemTypes.lastSignInMethod
        ? t("signInMethods.passkeys.onlyMethod")
        : writeErrorOf(removeSecondFactor.error, t);
  const busy = adding || recoveryCodes !== undefined;

  return (
    <Card title={t("signInMethods.passkeys.title")}>
      <div className="flex min-w-0 flex-col gap-4">
        <p className="m-0 type-body break-words text-muted-foreground">
          {t("signInMethods.passkeys.body")}
        </p>
        {passkeys.length === 0 ? null : (
          <>
            <p id={headingId} className="sr-only">
              {t("signInMethods.passkeys.title")}
            </p>
            <ul
              aria-labelledby={headingId}
              className="m-0 flex list-none flex-col rounded-lg border border-solid border-border p-0"
            >
              {passkeys.map((passkey) => (
                <PasskeyRow
                  key={passkey.id}
                  passkey={passkey}
                  disabled={busy}
                  removeDisabled={busy || kept}
                  describedBy={kept ? keptId : undefined}
                  onRename={() => {
                    setRenaming(passkey);
                  }}
                  onRemove={() => {
                    removeSecondFactor.reset();
                    setRemoving(passkey);
                  }}
                />
              ))}
            </ul>
            {kept ? (
              <p id={keptId} className="m-0 type-body-sm break-words text-subtle-foreground">
                {onlyMethod
                  ? t("signInMethods.passkeys.onlyMethod")
                  : t("signInMethods.lastForAdmin")}
              </p>
            ) : null}
          </>
        )}
        {removeError === undefined ? null : <Alert tone="danger">{removeError}</Alert>}
        {recoveryCodes === undefined ? null : (
          <div className="flex min-w-0 flex-col gap-2">
            <h3 className="m-0 type-label text-foreground">{t("recoveryCodes.title")}</h3>
            <RecoveryCodes
              codes={recoveryCodes}
              continueLabel={t("signInMethods.done")}
              onContinue={() => {
                setRecoveryCodes(undefined);
              }}
            />
          </div>
        )}
        {adding ? (
          <AddPasskeyForm
            onCancel={() => {
              setAdding(false);
            }}
            onAdded={(codes) => {
              setAdding(false);
              toast.show({ tone: "success", title: t("signInMethods.passkeys.added") });
              if (codes !== null) setRecoveryCodes(codes);
            }}
          />
        ) : null}
        {!supported ? (
          <Alert tone="warning">{t("signInMethods.passkeys.unsupported")}</Alert>
        ) : busy ? null : (
          <div>
            <Button
              variant="secondary"
              iconLeft={<Icon name="plus" size={14} />}
              onClick={() => {
                removeSecondFactor.reset();
                setAdding(true);
              }}
            >
              {t("signInMethods.passkeys.add")}
            </Button>
          </div>
        )}
      </div>
      <RenameDialog
        passkey={renaming}
        onClose={() => {
          setRenaming(undefined);
        }}
      />
      <Dialog
        open={removing !== undefined}
        tone="danger"
        title={t("signInMethods.passkeys.removeDialog.title", { name: removing?.name ?? "" })}
        description={t("signInMethods.passkeys.removeDialog.body")}
        closeLabel={t("signInMethods.close")}
        onClose={closeRemove}
        actions={
          <>
            <Button variant="secondary" onClick={closeRemove}>
              {t("signInMethods.cancel")}
            </Button>
            <Button
              variant="danger"
              loading={removeSecondFactor.isPending}
              onClick={() => {
                if (removing === undefined) return;
                removeSecondFactor.mutate(removing.id, {
                  onSuccess: () => {
                    toast.show({ tone: "success", title: t("signInMethods.passkeys.removed") });
                  },
                  onSettled: closeRemove,
                });
              }}
            >
              {t("signInMethods.passkeys.remove")}
            </Button>
          </>
        }
      />
    </Card>
  );
}

interface PasskeyRowProps {
  readonly passkey: SecondFactor;
  readonly disabled: boolean;
  readonly removeDisabled: boolean;
  /** The id of what says why it can't be removed, if anything does. */
  readonly describedBy: string | undefined;
  readonly onRename: () => void;
  readonly onRemove: () => void;
}

function PasskeyRow({
  passkey,
  disabled,
  removeDisabled,
  describedBy,
  onRename,
  onRemove,
}: PasskeyRowProps) {
  const { t, i18n } = useTranslation("accounts");
  const format = momentFormatter(i18n.language);
  return (
    <li className="flex min-h-row min-w-0 flex-wrap items-center gap-3 border-b border-solid border-border px-4 py-2 last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold break-words text-foreground">{passkey.name}</span>
        <span className="type-body-sm text-subtle-foreground">
          {t("signInMethods.authenticatorApps.addedAt", { moment: format(passkey.createdAt) })}
          {" · "}
          {passkey.lastUsedAt === null
            ? t("signInMethods.authenticatorApps.neverUsed")
            : t("signInMethods.authenticatorApps.lastUsedAt", {
                moment: format(passkey.lastUsedAt),
              })}
        </span>
      </span>
      <span className="flex flex-wrap gap-2">
        <Button
          variant="ghost"
          disabled={disabled}
          aria-label={t("signInMethods.passkeys.renameNamed", { name: passkey.name })}
          onClick={onRename}
        >
          {t("signInMethods.passkeys.rename")}
        </Button>
        <Button
          variant="danger-ghost"
          disabled={removeDisabled}
          aria-describedby={describedBy}
          aria-label={t("signInMethods.passkeys.removeNamed", { name: passkey.name })}
          onClick={onRemove}
        >
          {t("signInMethods.passkeys.remove")}
        </Button>
      </span>
    </li>
  );
}

/** The passkey's name, checked as the server checks it. */
function useNameField(initial: string) {
  const [name, setName] = useState(initial);
  const [checked, setChecked] = useState(false);
  const valid = passkeyNameSchema.safeParse(name).success;
  return { name, setName, checked, setChecked, valid };
}

interface AddPasskeyFormProps {
  readonly onCancel: () => void;
  /** With the member's new recovery codes when this was an admin's first second factor. */
  readonly onAdded: (recoveryCodes: readonly string[] | null) => void;
}

/** Names the new passkey, then has the browser make it. */
function AddPasskeyForm({ onCancel, onAdded }: AddPasskeyFormProps) {
  const { t } = useTranslation("accounts");
  const addPasskey = useAddPasskey();
  const field = useNameField(t("signInMethods.passkeys.defaultName"));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    field.setChecked(true);
    if (!field.valid) return;
    addPasskey.mutate(field.name.trim(), {
      onSuccess: (added) => {
        // Null: the member closed the browser's prompt, so the form stays as it was.
        if (added !== null) onAdded(added.recoveryCodes);
      },
    });
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
      <h3 className="m-0 type-label text-foreground">{t("signInMethods.passkeys.addTitle")}</h3>
      <Input
        label={t("signInMethods.passkeys.nameLabel")}
        autoComplete="off"
        value={field.name}
        onChange={(event) => {
          field.setName(event.target.value);
        }}
        hint={t("signInMethods.passkeys.nameHint", { max: PASSKEY_NAME_MAX_LENGTH })}
        error={
          field.checked && !field.valid
            ? t("signInMethods.passkeys.nameInvalid", { max: PASSKEY_NAME_MAX_LENGTH })
            : undefined
        }
      />
      {addPasskey.error === null ? null : (
        <Alert tone="danger">{writeErrorOf(addPasskey.error, t)}</Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="primary"
          iconLeft={<Icon name="key-round" size={14} />}
          loading={addPasskey.isPending}
        >
          {t("signInMethods.passkeys.create")}
        </Button>
        <Button variant="ghost" disabled={addPasskey.isPending} onClick={onCancel}>
          {t("signInMethods.cancel")}
        </Button>
      </div>
    </form>
  );
}

interface RenameDialogProps {
  /** The passkey to rename, or undefined while the dialog is closed. */
  readonly passkey: SecondFactor | undefined;
  readonly onClose: () => void;
}

function RenameDialog({ passkey, onClose }: RenameDialogProps) {
  const { t } = useTranslation("accounts");
  const formId = useId();
  return (
    <Dialog
      open={passkey !== undefined}
      title={t("signInMethods.passkeys.renameDialog.title", { name: passkey?.name ?? "" })}
      closeLabel={t("signInMethods.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("signInMethods.cancel")}
          </Button>
          <Button type="submit" form={formId}>
            {t("signInMethods.passkeys.renameDialog.save")}
          </Button>
        </>
      }
    >
      {/* Keyed by the passkey, so each rename starts from its own name. */}
      {passkey === undefined ? null : (
        <RenameForm key={passkey.id} formId={formId} passkey={passkey} onDone={onClose} />
      )}
    </Dialog>
  );
}

interface RenameFormProps {
  readonly formId: string;
  readonly passkey: SecondFactor;
  readonly onDone: () => void;
}

function RenameForm({ formId, passkey, onDone }: RenameFormProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const rename = useRenamePasskey();
  const field = useNameField(passkey.name);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    field.setChecked(true);
    if (!field.valid || rename.isPending) return;
    rename.mutate(
      { secondFactorId: passkey.id, name: field.name.trim() },
      {
        onSuccess: () => {
          toast.show({ tone: "success", title: t("signInMethods.passkeys.renamed") });
          onDone();
        },
      },
    );
  }

  return (
    <form id={formId} onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
      <Input
        label={t("signInMethods.passkeys.nameLabel")}
        autoComplete="off"
        value={field.name}
        onChange={(event) => {
          field.setName(event.target.value);
        }}
        hint={t("signInMethods.passkeys.nameHint", { max: PASSKEY_NAME_MAX_LENGTH })}
        error={
          field.checked && !field.valid
            ? t("signInMethods.passkeys.nameInvalid", { max: PASSKEY_NAME_MAX_LENGTH })
            : undefined
        }
      />
      {rename.error === null ? null : <Alert tone="danger">{writeErrorOf(rename.error, t)}</Alert>}
    </form>
  );
}
