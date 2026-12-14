import {
  SECOND_FACTOR_NAME_MAX_LENGTH,
  secondFactorNameSchema,
  totpCodeSchema,
  type SecondFactor,
  type SignInMethods,
  type TotpEnrolment,
} from "@nothomealone/contracts";
import { Alert, Button, Card, Dialog, Icon, Input, useToast } from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useAddTotp,
  useRemoveSecondFactor,
  useStartTotpEnrolment,
} from "../../../api/sign-in-methods.ts";
import { RecoveryCodes } from "../../../shell/second-factor/recovery-codes.tsx";
import {
  secondFactorFailureOf,
  TotpCodeInput,
  TotpQrCode,
} from "../../../shell/second-factor/totp-fields.tsx";
import { passkeysOf } from "./passkeys-section.tsx";
import { momentFormatter, writeErrorOf } from "./write-error.ts";

/**
 * The member's authenticator apps: add one by scanning its QR code and entering its first code,
 * or remove one. The first one also brings the member's recovery codes, shown only this once.
 */
export function AuthenticatorAppsSection({ methods }: { readonly methods: SignInMethods }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const headingId = useId();
  const startEnrolment = useStartTotpEnrolment();
  const removeSecondFactor = useRemoveSecondFactor();
  const [enrolment, setEnrolment] = useState<TotpEnrolment | undefined>(undefined);
  const [recoveryCodes, setRecoveryCodes] = useState<readonly string[] | undefined>(undefined);
  const [removing, setRemoving] = useState<SecondFactor | undefined>(undefined);
  const apps = methods.secondFactors.filter((secondFactor) => secondFactor.kind === "totp");
  const factorCount = apps.length + passkeysOf(methods).length;
  const lastForAdminId = useId();
  // An admin keeps a passkey or an app; the server refuses their last one too.
  const lastForAdmin = methods.secondFactorRequired && factorCount === 1;

  function start() {
    removeSecondFactor.reset();
    startEnrolment.mutate(undefined, { onSuccess: setEnrolment });
  }

  function closeRemove() {
    setRemoving(undefined);
  }

  const startError =
    startEnrolment.error === null ? undefined : writeErrorOf(startEnrolment.error, t);
  const removeError =
    removeSecondFactor.error === null ? undefined : writeErrorOf(removeSecondFactor.error, t);

  return (
    <Card title={t("signInMethods.authenticatorApps.title")}>
      <div className="flex min-w-0 flex-col gap-4">
        <p className="m-0 type-body break-words text-muted-foreground">
          {t("signInMethods.authenticatorApps.body")}
        </p>
        {methods.secondFactorRequired && factorCount === 0 ? (
          <Alert tone="warning">{t("secondFactorPrompt.body", { ns: "common" })}</Alert>
        ) : null}
        {apps.length === 0 ? null : (
          <>
            <p id={headingId} className="sr-only">
              {t("signInMethods.authenticatorApps.title")}
            </p>
            <ul
              aria-labelledby={headingId}
              className="m-0 flex list-none flex-col rounded-lg border border-solid border-border p-0"
            >
              {apps.map((app) => (
                <AppRow
                  key={app.id}
                  app={app}
                  disabled={enrolment !== undefined || recoveryCodes !== undefined || lastForAdmin}
                  describedBy={lastForAdmin ? lastForAdminId : undefined}
                  onRemove={() => {
                    removeSecondFactor.reset();
                    setRemoving(app);
                  }}
                />
              ))}
            </ul>
            {lastForAdmin ? (
              <p
                id={lastForAdminId}
                className="m-0 type-body-sm break-words text-subtle-foreground"
              >
                {t("signInMethods.lastForAdmin")}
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
        {enrolment === undefined ? null : (
          <AddAppForm
            key={enrolment.enrolmentToken}
            enrolment={enrolment}
            onRestart={start}
            onCancel={() => {
              setEnrolment(undefined);
            }}
            onAdded={(codes) => {
              setEnrolment(undefined);
              toast.show({ tone: "success", title: t("signInMethods.authenticatorApps.added") });
              if (codes !== null) setRecoveryCodes(codes);
            }}
          />
        )}
        {enrolment === undefined && recoveryCodes === undefined ? (
          <div>
            <Button
              variant="secondary"
              iconLeft={<Icon name="plus" size={14} />}
              loading={startEnrolment.isPending}
              onClick={start}
            >
              {t("signInMethods.authenticatorApps.add")}
            </Button>
          </div>
        ) : null}
        {startError === undefined ? null : <Alert tone="danger">{startError}</Alert>}
      </div>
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

interface AppRowProps {
  readonly app: SecondFactor;
  readonly disabled: boolean;
  /** The id of what says why it can't be removed, if anything does. */
  readonly describedBy: string | undefined;
  readonly onRemove: () => void;
}

function AppRow({ app, disabled, describedBy, onRemove }: AppRowProps) {
  const { t, i18n } = useTranslation("accounts");
  const format = momentFormatter(i18n.language);
  return (
    <li className="flex min-h-row min-w-0 flex-wrap items-center gap-3 border-b border-solid border-border px-4 py-2 last:border-b-0">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-body font-semibold break-words text-foreground">{app.name}</span>
        <span className="type-body-sm text-subtle-foreground">
          {t("signInMethods.authenticatorApps.addedAt", { moment: format(app.createdAt) })}
          {" · "}
          {app.lastUsedAt === null
            ? t("signInMethods.authenticatorApps.neverUsed")
            : t("signInMethods.authenticatorApps.lastUsedAt", { moment: format(app.lastUsedAt) })}
        </span>
      </span>
      <Button
        variant="danger-ghost"
        disabled={disabled}
        aria-describedby={describedBy}
        aria-label={t("signInMethods.authenticatorApps.removeNamed", { name: app.name })}
        onClick={onRemove}
      >
        {t("signInMethods.authenticatorApps.remove")}
      </Button>
    </li>
  );
}

interface AddAppFormProps {
  readonly enrolment: TotpEnrolment;
  /** Starts a new enrolment, as this one expired. */
  readonly onRestart: () => void;
  readonly onCancel: () => void;
  /** With the member's new recovery codes when this was their first second factor. */
  readonly onAdded: (recoveryCodes: readonly string[] | null) => void;
}

function AddAppForm({ enrolment, onRestart, onCancel, onAdded }: AddAppFormProps) {
  const { t } = useTranslation("accounts");
  const addTotp = useAddTotp();
  const [name, setName] = useState(() => t("signInMethods.authenticatorApps.defaultName"));
  const [code, setCode] = useState("");
  const [checked, setChecked] = useState(false);
  const nameValid = secondFactorNameSchema.safeParse(name).success;
  const codeValid = totpCodeSchema.safeParse(code).success;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
  const codeError =
    failure === "wrong-code"
      ? t("secondFactor.wrongCode")
      : checked && !codeValid
        ? t("secondFactor.codeRequired")
        : undefined;
  const formError =
    addTotp.error === null || failure !== undefined ? undefined : writeErrorOf(addTotp.error, t);

  return (
    <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
      <h3 className="m-0 type-label text-foreground">
        {t("signInMethods.authenticatorApps.addTitle")}
      </h3>
      <TotpQrCode enrolment={enrolment} />
      <Input
        label={t("signInMethods.authenticatorApps.nameLabel")}
        autoComplete="off"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
        }}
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
      />
      <TotpCodeInput
        label={t("secondFactor.codeLabel")}
        hint={t("secondFactor.codeHint")}
        value={code}
        onChange={(value) => {
          setCode(value);
          if (failure === "wrong-code") addTotp.reset();
        }}
        error={codeError}
      />
      {failure === "enrolment-expired" ? (
        <Alert
          tone="warning"
          action={
            <Button variant="secondary" onClick={onRestart}>
              {t("signInMethods.authenticatorApps.restart")}
            </Button>
          }
        >
          {t("signInMethods.authenticatorApps.expired")}
        </Alert>
      ) : null}
      {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" loading={addTotp.isPending}>
          {t("signInMethods.authenticatorApps.save")}
        </Button>
        <Button variant="ghost" disabled={addTotp.isPending} onClick={onCancel}>
          {t("signInMethods.cancel")}
        </Button>
      </div>
    </form>
  );
}
