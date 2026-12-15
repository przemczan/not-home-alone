import {
  SECOND_FACTOR_NAME_MAX_LENGTH,
  secondFactorNameSchema,
  totpCodeSchema,
  type SecondFactor,
  type SignInMethods,
  type TotpEnrolment,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  Field,
  FormDialog,
  Input,
  QrCodePanel,
  useToast,
} from "@nothomealone/design-system";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  useAddTotp,
  useRemoveSecondFactor,
  useStartTotpEnrolment,
} from "../../../api/sign-in-methods.ts";
import { secondFactorFailureOf, TotpCodeInput } from "../../../shell/second-factor/totp-fields.tsx";
import { AddButton, MethodList, MethodRow, RowAction } from "./method-parts.tsx";
import { passkeysOf } from "./passkeys-section.tsx";
import { RecoveryCodesDialog } from "./recovery-codes-dialog.tsx";
import { writeErrorOf } from "./write-error.ts";

/**
 * The member's authenticator apps: add one in a three-step dialog (scan its QR code, name it,
 * enter its first code), or remove one. The first one also brings the member's recovery codes,
 * shown only this once.
 */
export function AuthenticatorAppsSection({ methods }: { readonly methods: SignInMethods }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const startEnrolment = useStartTotpEnrolment();
  const removeSecondFactor = useRemoveSecondFactor();
  const [enrolment, setEnrolment] = useState<TotpEnrolment | undefined>(undefined);
  const [recoveryCodes, setRecoveryCodes] = useState<readonly string[] | undefined>(undefined);
  const [removing, setRemoving] = useState<SecondFactor | undefined>(undefined);
  const apps = methods.secondFactors.filter((secondFactor) => secondFactor.kind === "totp");
  const factorCount = apps.length + passkeysOf(methods).length;
  // An admin keeps a passkey or an app; the server refuses their last one too.
  const lastForAdmin = methods.secondFactorRequired && factorCount === 1;

  function start() {
    removeSecondFactor.reset();
    startEnrolment.mutate(undefined, { onSuccess: setEnrolment });
  }

  function closeRemove() {
    setRemoving(undefined);
  }

  // A failed restart shows in the dialog it was asked from; a failed start, here.
  const startError =
    startEnrolment.error === null || enrolment !== undefined
      ? undefined
      : writeErrorOf(startEnrolment.error, t);
  const removeError =
    removeSecondFactor.error === null ? undefined : writeErrorOf(removeSecondFactor.error, t);

  return (
    <Card
      title={t("signInMethods.authenticatorApps.title")}
      subtitle={t("signInMethods.authenticatorApps.body")}
      actions={
        <AddButton
          label={t("signInMethods.authenticatorApps.add")}
          loading={startEnrolment.isPending && enrolment === undefined}
          onClick={start}
        />
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {methods.secondFactorRequired && factorCount === 0 ? (
          <Alert tone="warning">{t("secondFactorPrompt.body", { ns: "common" })}</Alert>
        ) : null}
        {apps.length === 0 ? null : (
          <MethodList label={t("signInMethods.authenticatorApps.title")}>
            {apps.map((app) => (
              <MethodRow key={app.id} factor={app} icon="shield">
                <RowAction
                  label={t("signInMethods.authenticatorApps.removeNamed", { name: app.name })}
                  hint={
                    lastForAdmin
                      ? t("signInMethods.lastForAdmin")
                      : t("signInMethods.authenticatorApps.remove")
                  }
                  icon="trash-2"
                  danger
                  disabled={lastForAdmin}
                  onClick={() => {
                    removeSecondFactor.reset();
                    setRemoving(app);
                  }}
                />
              </MethodRow>
            ))}
          </MethodList>
        )}
        {apps.length > 0 && lastForAdmin ? (
          <p className="m-0 type-body-sm break-words text-subtle-foreground">
            {t("signInMethods.lastForAdmin")}
          </p>
        ) : null}
        {removeError === undefined ? null : <Alert tone="danger">{removeError}</Alert>}
        {startError === undefined ? null : <Alert tone="danger">{startError}</Alert>}
      </div>
      {enrolment === undefined ? null : (
        <AddAppDialog
          // A new enrolment, after Start again, starts the form over.
          key={enrolment.enrolmentToken}
          enrolment={enrolment}
          restarting={startEnrolment.isPending}
          restartError={
            startEnrolment.error === null ? undefined : writeErrorOf(startEnrolment.error, t)
          }
          onRestart={start}
          onClose={() => {
            setEnrolment(undefined);
            startEnrolment.reset();
          }}
          onAdded={(codes) => {
            setEnrolment(undefined);
            toast.show({ tone: "success", title: t("signInMethods.authenticatorApps.added") });
            // The first one goes straight on to the recovery codes.
            if (codes !== null) setRecoveryCodes(codes);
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
        title={t("signInMethods.authenticatorApps.removeDialog.title", {
          name: removing?.name ?? "",
        })}
        description={
          // Anyone but an admin turns the second step off with their last app.
          apps.length === 1 && !methods.secondFactorRequired
            ? t("signInMethods.authenticatorApps.removeDialog.lastBody")
            : t("signInMethods.authenticatorApps.removeDialog.body")
        }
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
                    toast.show({
                      tone: "success",
                      title: t("signInMethods.authenticatorApps.removed"),
                    });
                  },
                  onSettled: closeRemove,
                });
              }}
            >
              {t("signInMethods.authenticatorApps.remove")}
            </Button>
          </>
        }
      />
    </Card>
  );
}

/** One numbered step of adding an app: its number in a circle, then what it asks. */
function Step({ number, children }: { readonly number: number; readonly children: ReactNode }) {
  return (
    <li className="flex min-w-0 gap-3">
      {/* The list numbers the steps for screen readers; the circle is for the eye. */}
      <span
        aria-hidden="true"
        className="grid size-6 flex-none place-items-center rounded-full bg-secondary type-label text-foreground"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
    </li>
  );
}

interface AddAppDialogProps {
  readonly enrolment: TotpEnrolment;
  /** True while a new enrolment is asked for, after this one expired. */
  readonly restarting: boolean;
  /** Why asking for a new enrolment failed, if it did. */
  readonly restartError: string | undefined;
  /** Starts a new enrolment, as this one expired. */
  readonly onRestart: () => void;
  readonly onClose: () => void;
  /** With the member's new recovery codes when this was their first second factor. */
  readonly onAdded: (recoveryCodes: readonly string[] | null) => void;
}

/**
 * Adds an app in three numbered steps: scan the QR code (or type its key), name it, and enter the
 * code it shows. An expired QR code turns into a warning with "Start again" in its place.
 */
function AddAppDialog({
  enrolment,
  restarting,
  restartError,
  onRestart,
  onClose,
  onAdded,
}: AddAppDialogProps) {
  const { t } = useTranslation("accounts");
  const addTotp = useAddTotp();
  const [name, setName] = useState(() => t("signInMethods.authenticatorApps.defaultName"));
  const [code, setCode] = useState("");
  const [checked, setChecked] = useState(false);
  const nameValid = secondFactorNameSchema.safeParse(name).success;
  const codeValid = totpCodeSchema.safeParse(code).success;

  function submit() {
    setChecked(true);
    if (!nameValid || !codeValid) return;
    addTotp.mutate(
      { enrolmentToken: enrolment.enrolmentToken, code, name: name.trim() },
      {
        onSuccess: (added) => {
          onAdded(added.recoveryCodes);
        },
        onError: () => {
          setCode("");
        },
      },
    );
  }

  const failure = secondFactorFailureOf(addTotp.error);
  const expired = failure === "enrolment-expired";
  const codeError =
    failure === "wrong-code"
      ? t("secondFactor.wrongCode")
      : checked && !codeValid
        ? t("secondFactor.codeRequired")
        : undefined;
  const formError =
    restartError ??
    (addTotp.error === null || failure !== undefined ? undefined : writeErrorOf(addTotp.error, t));

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        // Closed mid-save, it would drop the first recovery codes, shown only once.
        if (!open && !addTotp.isPending) onClose();
      }}
      title={t("signInMethods.authenticatorApps.addTitle")}
      primary={{ label: t("signInMethods.authenticatorApps.add"), loading: addTotp.isPending }}
      cancelLabel={t("signInMethods.cancel")}
      closeLabel={t("signInMethods.close")}
      error={formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
      onSubmit={submit}
    >
      <ol className="m-0 flex list-none flex-col gap-5 p-0">
        <Step number={1}>
          <p className="m-0 type-label text-foreground">
            {t("signInMethods.authenticatorApps.scanStep")}
          </p>
          {expired ? (
            <Alert
              tone="warning"
              action={
                <Button variant="secondary" loading={restarting} onClick={onRestart}>
                  {t("signInMethods.authenticatorApps.restart")}
                </Button>
              }
            >
              {t("signInMethods.authenticatorApps.expired")}
            </Alert>
          ) : (
            <QrCodePanel
              qrCode={enrolment.qrCode}
              alt={t("secondFactor.qrCodeAlt")}
              setupKey={enrolment.setupKey}
              setupKeyLabel={t("signInMethods.authenticatorApps.setupKey")}
              copyMessages={{
                copy: () => t("signInMethods.authenticatorApps.copySetupKey"),
                copied: t("secondFactor.copied"),
                failed: () => t("secondFactor.copySetupKeyFailed"),
              }}
            />
          )}
        </Step>
        <Step number={2}>
          <Field
            label={t("signInMethods.authenticatorApps.nameStep")}
            width="lg"
            hint={t("signInMethods.authenticatorApps.nameHint", {
              max: SECOND_FACTOR_NAME_MAX_LENGTH,
            })}
            error={
              checked && !nameValid
                ? t("signInMethods.authenticatorApps.nameInvalid", {
                    max: SECOND_FACTOR_NAME_MAX_LENGTH,
                  })
                : undefined
            }
          >
            <Input
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
          </Field>
        </Step>
        <Step number={3}>
          <TotpCodeInput
            label={t("signInMethods.authenticatorApps.codeStep")}
            value={code}
            onChange={(value) => {
              setCode(value);
              if (failure === "wrong-code") addTotp.reset();
            }}
            error={codeError}
          />
        </Step>
      </ol>
    </FormDialog>
  );
}
