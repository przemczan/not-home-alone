import {
  EMAIL_ADDRESS_MAX_LENGTH,
  emailAddressSchema,
  MAIL_SERVER_HOST_MAX_LENGTH,
  MAIL_SERVER_PASSWORD_MAX_LENGTH,
  MAIL_SERVER_USERNAME_MAX_LENGTH,
  mailServerSecurities,
  problemTypes,
  SENDER_NAME_MAX_LENGTH,
  type EmailSendingFailure,
  type EmailSettings,
  type MailServer,
  type MailServerChange,
  type MailServerSecurity,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  Card,
  Dialog,
  Field,
  FieldRow,
  Input,
  PasswordInput,
  Section,
  Select,
  useToast,
} from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useRef, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { ApiProblem } from "../../api/client.ts";
import {
  useChangeEmailSettings,
  useEmailSettings,
  useSendTestEmail,
} from "../../api/email-settings.ts";
import { AdminGate } from "../../shell/admin-gate.tsx";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { SettingsFormSection } from "../../shell/settings-form-section.tsx";
import { SettingsLayout } from "./settings-layout.tsx";
import { SettingsLoadState } from "../../shell/settings-load-state.tsx";

/**
 * Settings › Email (docs/installation/decisions/0024-smtp-settings.md): an admin sets the mail
 * server the instance sends email through, turns email off, and sends a test email to check it.
 */
export function EmailSettingsPage() {
  return (
    <AdminGate>
      <EmailSettingsSections />
    </AdminGate>
  );
}

function EmailSettingsSections() {
  const { t } = useTranslation();
  const settings = useEmailSettings();
  return (
    <SettingsLayout current="email" intro={t("settings.email.intro")}>
      {settings.isSuccess ? (
        <>
          <MailServerForm settings={settings.data} />
          <TestEmailSection mailServerSaved={settings.data.mailServer !== null} />
        </>
      ) : (
        <SettingsLoadState
          title={t("settings.email.group")}
          query={settings}
          loadFailed={t("settings.email.loadFailed")}
          rows={4}
        />
      )}
    </SettingsLayout>
  );
}

/** The translation key of each security, under `settings.email.security`. */
const securityKeys = {
  tls: "tls",
  starttls: "starttls",
  none: "none",
} as const satisfies Record<MailServerSecurity, string>;

/** The port a security most often goes with, filled in when the admin picks it on a new server. */
const usualPorts = {
  tls: "465",
  starttls: "587",
  none: "25",
} as const satisfies Record<MailServerSecurity, string>;

// As the contract has it: a host name or address alone, without a scheme, port or path.
const hostPattern = /^[^\s/:@]+$/;

/** Why a save of the mail server, or turning email off, didn't work. */
function saveErrorText(error: Error | null, t: TFunction): string | undefined {
  if (error === null) return undefined;
  switch (problemTypeOf(error)) {
    case problemTypes.forbidden:
      return t("settings.email.forbidden");
    case problemTypes.recentSignInRequired:
      return t("settings.email.confirmNeeded");
    case problemTypes.validationFailed:
      return t("settings.email.invalid");
    default:
      return t(commonErrorKey(error));
  }
}

function MailServerForm({ settings }: { readonly settings: EmailSettings }) {
  const { t } = useTranslation();
  const toast = useToast();
  const revealLabels = usePasswordRevealLabels();
  const changeSettings = useChangeEmailSettings();
  const { mailServer } = settings;
  const [host, setHost] = useState(mailServer?.host ?? "");
  const [port, setPort] = useState(
    mailServer === null ? usualPorts.starttls : `${mailServer.port}`,
  );
  const [security, setSecurity] = useState<MailServerSecurity>(mailServer?.security ?? "starttls");
  const [username, setUsername] = useState(mailServer?.username ?? "");
  // Empty keeps the saved password; `clearPassword` removes it instead.
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [senderAddress, setSenderAddress] = useState(mailServer?.senderAddress ?? "");
  const [senderName, setSenderName] = useState(mailServer?.senderName ?? "");
  const [checked, setChecked] = useState(false);
  const [turningOff, setTurningOff] = useState(false);

  const passwordSaved = mailServer?.passwordSet === true && !clearPassword;
  const hostError =
    host.trim() === ""
      ? t("settings.email.host.required")
      : hostPattern.test(host.trim())
        ? undefined
        : t("settings.email.host.invalid");
  const portNumber = /^\d+$/.test(port.trim()) ? Number(port.trim()) : Number.NaN;
  const portError =
    Number.isInteger(portNumber) && portNumber >= 1 && portNumber <= 65_535
      ? undefined
      : t("settings.email.port.invalid");
  const senderAddressError = emailAddressSchema.safeParse(senderAddress.trim()).success
    ? undefined
    : t("settings.email.senderAddress.invalid");

  // An edit clears the last save's error, so it never stands beside values not yet saved.
  function edit<T>(setValue: (value: T) => void, value: T) {
    setValue(value);
    changeSettings.reset();
  }

  function changeSecurity(next: MailServerSecurity) {
    // A port the admin didn't type follows the security.
    if (port.trim() === usualPorts[security]) setPort(usualPorts[next]);
    edit(setSecurity, next);
  }

  /** The password to send: a new one when typed, null when cleared, left out to keep it. */
  function passwordChange(): Pick<MailServerChange, "password"> {
    if (password !== "") return { password };
    if (clearPassword) return { password: null };
    return {};
  }

  function showSaved(saved: MailServer | null) {
    setPassword("");
    setClearPassword(false);
    setChecked(false);
    if (saved === null) return;
    setHost(saved.host);
    setPort(`${saved.port}`);
    setSecurity(saved.security);
    setUsername(saved.username ?? "");
    setSenderAddress(saved.senderAddress);
    setSenderName(saved.senderName ?? "");
  }

  function submit() {
    setChecked(true);
    if (hostError !== undefined || portError !== undefined || senderAddressError !== undefined) {
      return;
    }
    const trimmedUsername = username.trim();
    const trimmedSenderName = senderName.trim();
    changeSettings.mutate(
      {
        mailServer: {
          host: host.trim(),
          port: portNumber,
          security,
          username: trimmedUsername === "" ? null : trimmedUsername,
          ...passwordChange(),
          senderAddress: senderAddress.trim(),
          senderName: trimmedSenderName === "" ? null : trimmedSenderName,
        },
      },
      {
        onSuccess: (saved) => {
          showSaved(saved.mailServer);
          toast.show({ tone: "success", title: t("settings.email.saved") });
        },
      },
    );
  }

  function turnOff() {
    changeSettings.mutate(
      { mailServer: null },
      {
        onSuccess: () => {
          setTurningOff(false);
          showSaved(null);
          toast.show({ tone: "success", title: t("settings.email.turnOff.done") });
        },
      },
    );
  }

  const saveError = turningOff ? undefined : saveErrorText(changeSettings.error, t);

  return (
    <>
      <SettingsFormSection
        title={t("settings.email.group")}
        description={mailServer === null ? t("settings.email.off") : t("settings.email.on")}
        saving={changeSettings.isPending && !turningOff}
        error={saveError}
        footnote={
          mailServer === null ? null : (
            <Button
              variant="danger-ghost"
              onClick={() => {
                changeSettings.reset();
                setTurningOff(true);
              }}
            >
              {t("settings.email.turnOff.button")}
            </Button>
          )
        }
        onSubmit={submit}
      >
        {/* The host is long and the port short: side by side from a tablet up, stacked on a phone. */}
        <FieldRow className="max-md:flex-col max-md:gap-4">
          <Field
            label={t("settings.email.host.label")}
            hint={t("settings.email.host.hint")}
            error={checked ? hostError : undefined}
            width="full"
          >
            <Input
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={MAIL_SERVER_HOST_MAX_LENGTH}
              value={host}
              onChange={(event) => {
                edit(setHost, event.target.value);
              }}
            />
          </Field>
          <Field
            label={t("settings.email.port.label")}
            error={checked ? portError : undefined}
            width="xs"
          >
            <Input
              inputMode="numeric"
              autoComplete="off"
              value={port}
              onChange={(event) => {
                edit(setPort, event.target.value);
              }}
            />
          </Field>
        </FieldRow>
        <Select
          label={t("settings.email.security.label")}
          hint={t(`settings.email.security.hints.${securityKeys[security]}`)}
          className="w-field-md max-w-full"
          value={security}
          options={mailServerSecurities.map((value) => ({
            value,
            label: t(`settings.email.security.options.${securityKeys[value]}`),
          }))}
          onChange={(value) => {
            const next = mailServerSecurities.find((candidate) => candidate === value);
            if (next !== undefined) changeSecurity(next);
          }}
        />
        <Field
          label={t("settings.email.username.label")}
          hint={t("settings.email.username.hint")}
          optional={t("settings.optional")}
        >
          <Input
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={MAIL_SERVER_USERNAME_MAX_LENGTH}
            value={username}
            onChange={(event) => {
              edit(setUsername, event.target.value);
            }}
          />
        </Field>
        <div className="flex min-w-0 flex-col gap-2">
          <PasswordInput
            label={t("settings.email.password.label")}
            autoComplete="new-password"
            revealLabels={revealLabels}
            maxLength={MAIL_SERVER_PASSWORD_MAX_LENGTH}
            placeholder={passwordSaved ? t("settings.email.password.saved") : undefined}
            hint={
              passwordSaved
                ? t("settings.email.password.savedHint")
                : clearPassword
                  ? t("settings.email.password.clearedHint")
                  : t("settings.email.password.hint")
            }
            value={password}
            onChange={(event) => {
              edit(setPassword, event.target.value);
            }}
          />
          {mailServer?.passwordSet === true ? (
            <div>
              <Button
                variant="ghost"
                onClick={() => {
                  setPassword("");
                  edit(setClearPassword, !clearPassword);
                }}
              >
                {clearPassword
                  ? t("settings.email.password.keep")
                  : t("settings.email.password.clear")}
              </Button>
            </div>
          ) : null}
        </div>
        <FieldRow className="max-md:flex-col max-md:gap-4">
          <Field
            label={t("settings.email.senderAddress.label")}
            hint={t("settings.email.senderAddress.hint")}
            error={checked ? senderAddressError : undefined}
            width="full"
          >
            <Input
              type="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={EMAIL_ADDRESS_MAX_LENGTH}
              value={senderAddress}
              onChange={(event) => {
                edit(setSenderAddress, event.target.value);
              }}
            />
          </Field>
          <Field
            label={t("settings.email.senderName.label")}
            hint={t("settings.email.senderName.hint")}
            optional={t("settings.optional")}
            width="full"
          >
            <Input
              autoComplete="off"
              maxLength={SENDER_NAME_MAX_LENGTH}
              value={senderName}
              onChange={(event) => {
                edit(setSenderName, event.target.value);
              }}
            />
          </Field>
        </FieldRow>
      </SettingsFormSection>
      <TurnOffDialog
        open={turningOff}
        pending={changeSettings.isPending}
        error={turningOff ? saveErrorText(changeSettings.error, t) : undefined}
        onConfirm={turnOff}
        onClose={() => {
          changeSettings.reset();
          setTurningOff(false);
        }}
      />
    </>
  );
}

/** Asks before turning email off, which forgets the mail server's password. */
function TurnOffDialog({
  open,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  readonly open: boolean;
  readonly pending: boolean;
  readonly error: string | undefined;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      tone="danger"
      title={t("settings.email.turnOff.title")}
      description={t("settings.email.turnOff.body")}
      closeLabel={t("settings.email.turnOff.close")}
      initialFocus={cancel}
      onClose={onClose}
      actions={
        <>
          <Button ref={cancel} variant="secondary" onClick={onClose}>
            {t("settings.email.turnOff.cancel")}
          </Button>
          <Button variant="danger" loading={pending} onClick={onConfirm}>
            {t("settings.email.turnOff.confirm")}
          </Button>
        </>
      }
    >
      {error === undefined ? null : <Alert tone="danger">{error}</Alert>}
    </Dialog>
  );
}

/** The translation key of each sending failure, under `settings.email.test`. */
const sendingFailureKeys = {
  "connection-failed": "connectionFailed",
  "authentication-failed": "authenticationFailed",
  rejected: "rejected",
} as const satisfies Record<EmailSendingFailure, string>;

/** Why the test email wasn't sent, in words. */
function testErrorText(error: Error, t: TFunction): string {
  switch (problemTypeOf(error)) {
    case problemTypes.emailNotSet:
      return t("settings.email.test.notSet");
    case problemTypes.emailSendingFailed: {
      const reasons: readonly string[] =
        error instanceof ApiProblem ? (error.problem.reasons ?? []) : [];
      const failure = Object.entries(sendingFailureKeys).find(([reason]) =>
        reasons.includes(reason),
      );
      return failure === undefined
        ? t("settings.email.test.failed")
        : t(`settings.email.test.${failure[1]}`);
    }
    case problemTypes.rateLimited:
      return t("settings.email.test.rateLimited");
    case problemTypes.forbidden:
      return t("settings.email.forbidden");
    default:
      return t(commonErrorKey(error));
  }
}

/** "Test email": sends one through the saved mail server, and says whether it went. */
function TestEmailSection({ mailServerSaved }: { readonly mailServerSaved: boolean }) {
  const { t } = useTranslation();
  const sendTest = useSendTestEmail();
  const [to, setTo] = useState("");
  const [checked, setChecked] = useState(false);
  const toError = emailAddressSchema.safeParse(to.trim()).success
    ? undefined
    : t("settings.email.test.invalidAddress");

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendTest.isPending || !mailServerSaved) return;
    setChecked(true);
    if (toError !== undefined) return;
    sendTest.mutate(to.trim());
  }

  return (
    <Section title={t("settings.email.test.title")} description={t("settings.email.test.intro")}>
      <Card>
        <form noValidate onSubmit={submit} className="flex min-w-0 flex-col gap-4">
          <Field
            label={t("settings.email.test.to")}
            hint={mailServerSaved ? undefined : t("settings.email.test.needsMailServer")}
            error={checked ? toError : undefined}
            width="lg"
          >
            <Input
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={EMAIL_ADDRESS_MAX_LENGTH}
              disabled={!mailServerSaved}
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                sendTest.reset();
              }}
            />
          </Field>
          <div>
            <Button
              type="submit"
              variant="secondary"
              disabled={!mailServerSaved}
              loading={sendTest.isPending}
            >
              {t("settings.email.test.send")}
            </Button>
          </div>
          {sendTest.isSuccess ? (
            <Alert tone="success">
              {t("settings.email.test.sent", { to: sendTest.variables })}
            </Alert>
          ) : null}
          {sendTest.error === null ? null : (
            <Alert tone="danger">{testErrorText(sendTest.error, t)}</Alert>
          )}
        </form>
      </Card>
    </Section>
  );
}
