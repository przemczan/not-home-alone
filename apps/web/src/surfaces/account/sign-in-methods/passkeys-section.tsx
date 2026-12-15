import {
  PASSKEY_NAME_MAX_LENGTH,
  passkeyNameSchema,
  problemTypes,
  type SecondFactor,
  type SignInMethods,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  Field,
  FormDialog,
  Input,
  useToast,
} from "@nothomealone/design-system";
import { useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { passkeysSupported } from "../../../api/passkey-ceremony.ts";
import {
  useAddPasskey,
  useRemoveSecondFactor,
  useRenamePasskey,
} from "../../../api/sign-in-methods.ts";
import { problemTypeOf } from "../../../shell/errors.ts";
import { AddButton, MethodList, MethodRow, RowAction } from "./method-parts.tsx";
import { RecoveryCodesDialog } from "./recovery-codes-dialog.tsx";
import { writeErrorOf } from "./write-error.ts";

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
  const keptReason = onlyMethod
    ? t("signInMethods.passkeys.onlyMethod")
    : lastForAdmin
      ? t("signInMethods.lastForAdmin")
      : undefined;

  function closeRemove() {
    setRemoving(undefined);
  }

  const removeError =
    removeSecondFactor.error === null
      ? undefined
      : problemTypeOf(removeSecondFactor.error) === problemTypes.lastSignInMethod
        ? t("signInMethods.passkeys.onlyMethod")
        : writeErrorOf(removeSecondFactor.error, t);

  return (
    <Card
      title={t("signInMethods.passkeys.title")}
      subtitle={t("signInMethods.passkeys.body")}
      actions={
        supported ? (
          <AddButton
            label={t("signInMethods.passkeys.add")}
            onClick={() => {
              removeSecondFactor.reset();
              setAdding(true);
            }}
          />
        ) : null
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {supported ? null : <Alert tone="warning">{t("signInMethods.passkeys.unsupported")}</Alert>}
        {passkeys.length === 0 ? null : (
          <MethodList label={t("signInMethods.passkeys.title")}>
            {passkeys.map((passkey) => (
              <MethodRow key={passkey.id} factor={passkey} icon="key-round">
                <RowAction
                  label={t("signInMethods.passkeys.renameNamed", { name: passkey.name })}
                  hint={t("signInMethods.passkeys.rename")}
                  icon="pencil"
                  onClick={() => {
                    setRenaming(passkey);
                  }}
                />
                <RowAction
                  label={t("signInMethods.passkeys.removeNamed", { name: passkey.name })}
                  hint={keptReason ?? t("signInMethods.passkeys.remove")}
                  icon="trash-2"
                  danger
                  disabled={keptReason !== undefined}
                  onClick={() => {
                    removeSecondFactor.reset();
                    setRemoving(passkey);
                  }}
                />
              </MethodRow>
            ))}
          </MethodList>
        )}
        {passkeys.length === 0 || keptReason === undefined ? null : (
          <p className="m-0 type-body-sm break-words text-subtle-foreground">{keptReason}</p>
        )}
        {removeError === undefined ? null : <Alert tone="danger">{removeError}</Alert>}
      </div>
      {/* Each mounted only while open, so each opening starts from its own name. */}
      {adding ? (
        <AddPasskeyDialog
          onClose={() => {
            setAdding(false);
          }}
          onAdded={(codes) => {
            setAdding(false);
            toast.show({ tone: "success", title: t("signInMethods.passkeys.added") });
            // An admin's first one goes straight on to their recovery codes.
            if (codes !== null) setRecoveryCodes(codes);
          }}
        />
      ) : null}
      {renaming === undefined ? null : (
        <RenamePasskeyDialog
          key={renaming.id}
          passkey={renaming}
          onClose={() => {
            setRenaming(undefined);
          }}
        />
      )}
      <RecoveryCodesDialog
        codes={recoveryCodes}
        onDone={() => {
          setRecoveryCodes(undefined);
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

/** The passkey's name, checked as the server checks it. */
function useNameField(initial: string) {
  const [name, setName] = useState(initial);
  const [checked, setChecked] = useState(false);
  const valid = passkeyNameSchema.safeParse(name).success;
  return { name, setName, checked, setChecked, valid };
}

interface NameFieldProps {
  readonly field: ReturnType<typeof useNameField>;
  /** The dialog's initial focus. */
  readonly inputRef: RefObject<HTMLInputElement | null>;
}

/** The Name field of the add and rename dialogs, `lg` wide. */
function NameField({ field, inputRef }: NameFieldProps) {
  const { t } = useTranslation("accounts");
  return (
    <Field
      label={t("signInMethods.passkeys.nameLabel")}
      width="lg"
      hint={t("signInMethods.passkeys.nameHint", { max: PASSKEY_NAME_MAX_LENGTH })}
      error={
        field.checked && !field.valid
          ? t("signInMethods.passkeys.nameInvalid", { max: PASSKEY_NAME_MAX_LENGTH })
          : undefined
      }
    >
      <Input
        ref={inputRef}
        autoComplete="off"
        value={field.name}
        onChange={(event) => {
          field.setName(event.target.value);
        }}
      />
    </Field>
  );
}

interface AddPasskeyDialogProps {
  readonly onClose: () => void;
  /** With the member's new recovery codes when this was an admin's first second factor. */
  readonly onAdded: (recoveryCodes: readonly string[] | null) => void;
}

/**
 * Names the new passkey, then has the browser make it: while its prompt is open, the primary
 * shows its spinner and says so.
 */
function AddPasskeyDialog({ onClose, onAdded }: AddPasskeyDialogProps) {
  const { t } = useTranslation("accounts");
  const addPasskey = useAddPasskey();
  const field = useNameField(t("signInMethods.passkeys.defaultName"));
  const nameInput = useRef<HTMLInputElement>(null);

  function submit() {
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
    <FormDialog
      open
      onOpenChange={(open) => {
        // Closed mid-save, it would drop an admin's first recovery codes, shown only once.
        if (!open && !addPasskey.isPending) onClose();
      }}
      initialFocus={nameInput}
      title={t("signInMethods.passkeys.addTitle")}
      description={t("signInMethods.passkeys.addDescription")}
      primary={{
        label: addPasskey.isPending
          ? t("signInMethods.passkeys.waiting")
          : t("signInMethods.passkeys.create"),
        loading: addPasskey.isPending,
      }}
      cancelLabel={t("signInMethods.cancel")}
      closeLabel={t("signInMethods.close")}
      error={
        addPasskey.error === null ? null : (
          <Alert tone="danger">{writeErrorOf(addPasskey.error, t)}</Alert>
        )
      }
      onSubmit={submit}
    >
      <NameField field={field} inputRef={nameInput} />
    </FormDialog>
  );
}

interface RenamePasskeyDialogProps {
  readonly passkey: SecondFactor;
  readonly onClose: () => void;
}

function RenamePasskeyDialog({ passkey, onClose }: RenamePasskeyDialogProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const rename = useRenamePasskey();
  const field = useNameField(passkey.name);
  const nameInput = useRef<HTMLInputElement>(null);

  function submit() {
    field.setChecked(true);
    if (!field.valid) return;
    rename.mutate(
      { secondFactorId: passkey.id, name: field.name.trim() },
      {
        onSuccess: () => {
          toast.show({ tone: "success", title: t("signInMethods.passkeys.renamed") });
          onClose();
        },
      },
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      initialFocus={nameInput}
      title={t("signInMethods.passkeys.renameDialog.title")}
      primary={{ label: t("signInMethods.passkeys.renameDialog.save"), loading: rename.isPending }}
      cancelLabel={t("signInMethods.cancel")}
      closeLabel={t("signInMethods.close")}
      error={
        rename.error === null ? null : <Alert tone="danger">{writeErrorOf(rename.error, t)}</Alert>
      }
      onSubmit={submit}
    >
      <NameField field={field} inputRef={nameInput} />
    </FormDialog>
  );
}
