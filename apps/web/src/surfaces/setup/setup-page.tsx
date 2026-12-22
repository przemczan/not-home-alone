import {
  displayNameSchema,
  FAMILY_NAME_MAX_LENGTH,
  familyNameSchema,
  problemTypes,
  totpCodeSchema,
  usernameSchema,
  type SetupLinkDetails,
} from "@nothomealone/contracts";
import {
  Alert,
  Button,
  cn,
  Field,
  Icon,
  Input,
  PasswordInput,
  RadioGroup,
  Select,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useInstance } from "../../api/instance.ts";
import { passkeysSupported } from "../../api/passkey-ceremony.ts";
import {
  useCheckSetupSecondFactor,
  useCompleteSetup,
  useCreateSetupPasskey,
  useSetupLink,
  useSetupSecondFactor,
  type NewPasskey,
  type SetupSecondFactor,
  type SetupTotp,
} from "../../api/setup.ts";
import { CredentialChoice } from "../../shell/credential-choice.tsx";
import { commonErrorKey, passkeyErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useTokenFromAddress } from "../../shell/fragment-token.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { RecoveryCodes } from "../../shell/second-factor/recovery-codes.tsx";
import {
  secondFactorFailureOf,
  TotpCodeInput,
  TotpQrCode,
} from "../../shell/second-factor/totp-fields.tsx";
import { SignedOutActions, SignedOutCard, SignedOutForm } from "../../shell/signed-out-card.tsx";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";
import { timeZoneOptions } from "../../shell/time-zones.ts";
import { useFieldValidation } from "../../shell/use-field-validation.ts";

export function SetupPage() {
  const { t } = useTranslation("accounts");
  const token = useTokenFromAddress();
  if (token === undefined) {
    return <Message title={t("setup.noLink.title")} body={t("setup.noLink.body")} />;
  }
  // Keyed by the token, so another link starts afresh.
  return <SetupWithLink key={token} token={token} />;
}

/** An admin's recovery codes after set-up, with the family they belong to. */
interface SavedSetup {
  readonly recoveryCodes: readonly string[];
  readonly familyName: string | null;
}

function SetupWithLink({ token }: { readonly token: string }) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const link = useSetupLink(token);
  const [linkUsedUp, setLinkUsedUp] = useState(false);
  // Shown only this once: before the link's own state, which a refetch now answers as used.
  const [saved, setSaved] = useState<SavedSetup | undefined>(undefined);

  if (saved !== undefined) {
    return (
      <SignedOutCard title={t("recoveryCodes.title")} familyName={saved.familyName ?? undefined}>
        <RecoveryCodes
          codes={saved.recoveryCodes}
          continueLabel={t("setup.continue")}
          onContinue={() => {
            void navigate({ to: "/", replace: true });
          }}
        />
      </SignedOutCard>
    );
  }
  if (linkUsedUp || problemTypeOf(link.error) === problemTypes.setupLinkInvalid) {
    return <Message title={t("setup.invalid.title")} body={t("setup.invalid.body")} />;
  }
  if (link.isError) {
    return (
      <SignedOutCard title={t("setup.title")}>
        <Alert tone="danger">{t(commonErrorKey(link.error), { ns: "common" })}</Alert>
      </SignedOutCard>
    );
  }
  if (link.isPending) {
    return (
      <SignedOutCard title={t("setup.title")}>
        <p className="m-0 type-body text-muted-foreground">{t("setup.checking")}</p>
      </SignedOutCard>
    );
  }
  const details = link.data;
  return (
    <SetupForm
      token={token}
      details={details}
      onLinkUsedUp={() => {
        setLinkUsedUp(true);
      }}
      onRecoveryCodes={(recoveryCodes) => {
        setSaved({ recoveryCodes, familyName: details.familyName });
      }}
    />
  );
}

function Message({ title, body }: { readonly title: string; readonly body: string }) {
  return <SignedOutCard title={title} description={body} />;
}

interface SetupFormProps {
  readonly token: string;
  readonly details: SetupLinkDetails;
  readonly onLinkUsedUp: () => void;
  /** An admin's set-up is done: their recovery codes, to show this once. */
  readonly onRecoveryCodes: (recoveryCodes: readonly string[]) => void;
}

/**
 * A step of setting up: the first admin's account (username, name and password), an admin's
 * second factor (a passkey or an authenticator app), the family's name and time zone, or only a
 * password for a reset admin, and a passkey or a password for a member added beforehand.
 */
type SetupStep = "account" | "second-factor" | "family" | "password";

/**
 * The steps a link goes through, in order; the last one sends the set-up. An admin adds their
 * second factor before anything else of the family's.
 */
const stepsByPurpose = {
  "first-admin": ["account", "second-factor", "family"],
  "admin-reset": ["password", "second-factor"],
  member: ["password"],
} as const satisfies Record<SetupLinkDetails["purpose"], readonly [SetupStep, ...SetupStep[]]>;

/**
 * The link's steps; in demo mode without the admin's second factor, which no admin needs there
 * (docs/accounts-and-access/decisions/0028-demo-mode.md). Every link's first step is another one.
 */
function stepsOf(
  purpose: SetupLinkDetails["purpose"],
  demoMode: boolean,
): readonly [SetupStep, ...SetupStep[]] {
  const [first, ...rest] = stepsByPurpose[purpose];
  if (!demoMode) return [first, ...rest];
  return [first, ...rest.filter((step) => step !== "second-factor")];
}

/** How an admin proves each sign-in a second time. */
type SecondStep = "totp" | "passkey";

/** How a member added beforehand signs in. */
type Credential = "password" | "passkey";

/** The fields whose errors show once they lose focus after a change, or on Continue. */
type SetupField = "username" | "displayName" | "password" | "code" | "familyName";

/** The fields each step checks on Continue. */
const fieldsOfStep = {
  account: ["username", "displayName", "password"],
  "second-factor": ["code"],
  family: ["familyName"],
  password: ["password"],
} as const satisfies Record<SetupStep, readonly SetupField[]>;

function SetupForm({ token, details, onLinkUsedUp, onRecoveryCodes }: SetupFormProps) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const completeSetup = useCompleteSetup();
  const checkSecondFactor = useCheckSetupSecondFactor();
  const createPasskey = useCreateSetupPasskey();
  const revealLabels = usePasswordRevealLabels();
  const [passkeys] = useState(passkeysSupported);
  const instance = useInstance();
  const steps = stepsOf(details.purpose, instance.data?.demoMode === true);
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex] ?? steps[0];
  const lastStep = stepIndex === steps.length - 1;
  const secondFactorStep = steps.indexOf("second-factor");
  const [secondStep, setSecondStep] = useState<SecondStep>("totp");
  const [credential, setCredential] = useState<Credential>("password");
  // Started once the member reaches it, so its 15 minutes don't run out on the account step.
  const enrolment = useSetupSecondFactor(
    token,
    secondStep === "totp" && secondFactorStep !== -1 && stepIndex >= secondFactorStep,
  );
  const [code, setCode] = useState("");
  // The code the server checked, with the enrolment token to set up with.
  const [confirmed, setConfirmed] = useState<SetupTotp | undefined>(undefined);
  // The admin's passkey, made on its step and sent with the set-up.
  const [passkey, setPasskey] = useState<NewPasskey | undefined>(undefined);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [familyName, setFamilyName] = useState(details.familyName ?? "");
  const [timeZone, setTimeZone] = useState(
    details.purpose === "first-admin" ? details.serverTimeZone : "",
  );
  const validation = useFieldValidation<SetupField>();

  const usernameValid = usernameSchema.safeParse(username).success;
  const displayNameValid = displayNameSchema.safeParse(displayName).success;
  const lengthRejection = passwordLengthRejection(password);
  const familyNameValid = familyNameSchema.safeParse(familyName).success;
  const memberPasskey = details.purpose === "member" && credential === "passkey";

  const stepValid: Record<SetupStep, boolean> = {
    account: usernameValid && displayNameValid && lengthRejection === undefined,
    "second-factor":
      secondStep === "passkey" || (enrolment.isSuccess && totpCodeSchema.safeParse(code).success),
    family: familyNameValid && timeZone !== "",
    password: memberPasskey || lengthRejection === undefined,
  };

  /** The second factor the set-up sends, as chosen and made so far. */
  const chosenSecondFactor: SetupSecondFactor | undefined =
    secondStep === "passkey" ? (passkey === undefined ? undefined : { passkey }) : confirmed;

  function goTo(index: number) {
    setStepIndex(index);
    completeSetup.reset();
    checkSecondFactor.reset();
    createPasskey.reset();
  }

  /** Back to a fresh authenticator app, as the one started has expired. */
  function restartEnrolment() {
    setCode("");
    setConfirmed(undefined);
    void enrolment.refetch();
  }

  function send(secondFactor: SetupSecondFactor | undefined, newPasskey?: NewPasskey) {
    const trimmedFamilyName = familyName.trim();
    const withSecondFactor = secondFactor === undefined ? {} : { secondFactor };
    completeSetup.mutate(
      details.purpose === "first-admin"
        ? {
            token,
            username: username.trim(),
            displayName: displayName.trim(),
            password,
            ...(trimmedFamilyName === "" ? {} : { familyName: trimmedFamilyName }),
            timeZone,
            ...withSecondFactor,
          }
        : newPasskey === undefined
          ? { token, password, ...withSecondFactor }
          : { token, passkey: newPasskey },
      {
        onSuccess: (completed) => {
          if (completed.recoveryCodes === null) void navigate({ to: "/", replace: true });
          else onRecoveryCodes(completed.recoveryCodes);
        },
        onError: (error) => {
          const type = problemTypeOf(error);
          if (type === problemTypes.setupLinkInvalid) onLinkUsedUp();
          // The authenticator app's enrolment ran out: the member scans a new one.
          if (type === problemTypes.secondFactorFailed && secondFactorStep !== -1) {
            restartEnrolment();
            setStepIndex(secondFactorStep);
            validation.focusFirstError();
          }
          // The admin's passkey was refused, as when its challenge ran out: they make it again.
          if (type === problemTypes.passkeyFailed && secondFactorStep !== -1) {
            setPasskey(undefined);
            setStepIndex(secondFactorStep);
          }
          // The account's own fields say what the server refused, so the member goes back to them.
          if (type === problemTypes.usernameTaken || type === problemTypes.passwordRejected) {
            const passwordStep = steps.findIndex(
              (candidate) => candidate === "account" || candidate === "password",
            );
            if (passwordStep !== -1) setStepIndex(passwordStep);
            validation.focusFirstError();
          }
        },
      },
    );
  }

  /** Goes on from a step whose fields are valid: to the next step, or sends the set-up. */
  function goOn(secondFactor: SetupSecondFactor | undefined) {
    if (lastStep) send(secondFactor);
    else goTo(stepIndex + 1);
  }

  /** Has the browser make the link's passkey, then goes on with it; nothing when cancelled. */
  function makePasskey(then: (made: NewPasskey) => void) {
    completeSetup.reset();
    createPasskey.mutate(
      details.purpose === "first-admin"
        ? { token, username: username.trim(), displayName: displayName.trim() }
        : { token },
      {
        onSuccess: (response) => {
          if (response !== null) then({ response });
        },
        onError: (error) => {
          if (problemTypeOf(error) === problemTypes.setupLinkInvalid) onLinkUsedUp();
        },
      },
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    validation.checkAll(step === "password" && memberPasskey ? [] : fieldsOfStep[step]);
    if (step === "password" && memberPasskey) {
      makePasskey((made) => {
        send(undefined, made);
      });
      return;
    }
    if (step === "second-factor" && secondStep === "passkey") {
      if (passkey !== undefined) {
        goOn({ passkey });
        return;
      }
      makePasskey((made) => {
        setPasskey(made);
        goOn({ passkey: made });
      });
      return;
    }
    // The authenticator app couldn't be started: Continue tries again.
    if (step === "second-factor" && enrolment.isError) {
      void enrolment.refetch();
      return;
    }
    if (!stepValid[step]) return;
    if (step !== "second-factor" || !enrolment.isSuccess || confirmed?.code === code) {
      goOn(chosenSecondFactor);
      return;
    }
    // The code is checked before going on, so a wrong one is said here, not at the end.
    checkSecondFactor.mutate(
      { token, enrolmentToken: enrolment.data.enrolmentToken, code },
      {
        onSuccess: (answer) => {
          const secondFactor = { enrolmentToken: answer.enrolmentToken, code };
          setConfirmed(secondFactor);
          goOn(secondFactor);
        },
        onError: (error) => {
          if (problemTypeOf(error) === problemTypes.setupLinkInvalid) onLinkUsedUp();
          else if (secondFactorFailureOf(error) === "enrolment-expired") restartEnrolment();
          else setCode("");
          validation.focusFirstError();
        },
      },
    );
  }

  const error = completeSetup.error;
  const errorType = problemTypeOf(error);
  const rejections = passwordRejectionsOf(error);
  const usernameError =
    validation.shows("username") && !usernameValid ? t("validation.username") : undefined;
  const passwordError =
    validation.shows("password") && lengthRejection !== undefined
      ? t(`passwordRejected.${lengthRejection}`)
      : rejections.length > 0
        ? rejections.map((reason) => t(`passwordRejected.${reason}`)).join(" ")
        : undefined;
  const secondFactorFailure =
    secondFactorFailureOf(checkSecondFactor.error) ?? secondFactorFailureOf(error);
  const codeError =
    secondFactorFailure === "enrolment-expired"
      ? t("secondFactor.expired")
      : secondFactorFailure === "wrong-code"
        ? t("secondFactor.wrongCode")
        : validation.shows("code") && !totpCodeSchema.safeParse(code).success
          ? t("secondFactor.codeRequired")
          : undefined;
  const otherError =
    createPasskey.error ??
    (checkSecondFactor.error !== null && secondFactorFailure === undefined
      ? checkSecondFactor.error
      : enrolment.isError && step === "second-factor" && secondStep === "totp"
        ? enrolment.error
        : error);
  const formError =
    otherError === null ||
    (otherError === error &&
      (errorType === problemTypes.usernameTaken ||
        errorType === problemTypes.passwordRejected ||
        errorType === problemTypes.secondFactorFailed))
      ? undefined
      : t(passkeyErrorKey(otherError), { ns: "common" });
  const pending = completeSetup.isPending || checkSecondFactor.isPending || createPasskey.isPending;

  const passwordField = (
    <PasswordInput
      label={t("fields.password")}
      autoComplete="new-password"
      revealLabels={revealLabels}
      value={password}
      onChange={(event) => {
        setPassword(event.target.value);
        validation.changed("password");
      }}
      onBlur={() => {
        validation.blurred("password");
      }}
      hint={t("passwordHint")}
      error={passwordError}
    />
  );

  function fields() {
    if (step === "account") {
      return (
        <>
          <Input
            label={t("fields.username")}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              validation.changed("username");
              // A passkey made already carries the name as it was, so it is made again.
              setPasskey(undefined);
            }}
            onBlur={() => {
              validation.blurred("username");
            }}
            hint={t("usernameHint")}
            error={
              usernameError ??
              (errorType === problemTypes.usernameTaken ? t("usernameTaken") : undefined)
            }
          />
          <Input
            label={t("fields.displayName")}
            autoComplete="name"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
              validation.changed("displayName");
              setPasskey(undefined);
            }}
            onBlur={() => {
              validation.blurred("displayName");
            }}
            error={
              validation.shows("displayName") && !displayNameValid
                ? t("validation.displayName")
                : undefined
            }
          />
          {passwordField}
        </>
      );
    }
    if (step === "second-factor") {
      return (
        <>
          <RadioGroup
            label={t("setup.secondStep.label")}
            variant="card"
            value={secondStep}
            onChange={(value) => {
              setSecondStep(value === "passkey" ? "passkey" : "totp");
              completeSetup.reset();
              checkSecondFactor.reset();
              createPasskey.reset();
            }}
            options={[
              {
                value: "passkey",
                label: t("setup.secondStep.passkey"),
                icon: <Icon name="key-round" size={20} />,
                description: passkeys
                  ? t("setup.secondStep.passkeyHint")
                  : t("credentialChoice.unsupported"),
                disabled: !passkeys,
              },
              {
                value: "totp",
                label: t("setup.secondStep.totp"),
                icon: <Icon name="smartphone" size={20} />,
                description: t("setup.secondStep.totpHint"),
              },
            ]}
          />
          {secondStep === "passkey" ? (
            passkey === undefined ? null : (
              <Alert tone="success">{t("setup.passkey.created")}</Alert>
            )
          ) : !enrolment.isSuccess ? (
            enrolment.isError ? null : (
              <p className="m-0 type-body text-muted-foreground">
                {t("setup.authenticator.starting")}
              </p>
            )
          ) : (
            <>
              <TotpQrCode enrolment={enrolment.data} />
              <TotpCodeInput
                label={t("secondFactor.codeLabel")}
                hint={t("secondFactor.codeHint")}
                value={code}
                onChange={(value) => {
                  setCode(value);
                  checkSecondFactor.reset();
                }}
                error={codeError}
              />
            </>
          )}
        </>
      );
    }
    if (step === "family") {
      return (
        <>
          <Field
            label={t("setup.family.name.label")}
            optional={t("settings.optional", { ns: "common" })}
            hint={t("setup.family.name.hint", { max: FAMILY_NAME_MAX_LENGTH })}
            error={
              validation.shows("familyName") && !familyNameValid
                ? t("setup.family.name.tooLong", { max: FAMILY_NAME_MAX_LENGTH })
                : undefined
            }
          >
            <Input
              autoComplete="off"
              value={familyName}
              onChange={(event) => {
                setFamilyName(event.target.value);
                validation.changed("familyName");
              }}
              onBlur={() => {
                validation.blurred("familyName");
              }}
            />
          </Field>
          <Select
            label={t("setup.family.timeZone.label")}
            hint={t("setup.family.timeZone.hint")}
            value={timeZone}
            options={timeZoneOptions(timeZone)}
            onChange={(value) => {
              setTimeZone(value);
            }}
          />
        </>
      );
    }
    if (details.purpose !== "member") return passwordField;
    return (
      <>
        <CredentialChoice
          value={credential}
          onChange={(value) => {
            setCredential(value);
            completeSetup.reset();
            createPasskey.reset();
          }}
        />
        {credential === "password" ? passwordField : null}
      </>
    );
  }

  const heading = headingOf(details, step, secondStep, secondFactorStep !== -1, t);

  if (problemTypeOf(enrolment.error) === problemTypes.setupLinkInvalid) {
    return <Message title={t("setup.invalid.title")} body={t("setup.invalid.body")} />;
  }
  return (
    <SignedOutCard
      title={heading.title}
      description={heading.description}
      familyName={details.familyName ?? undefined}
      above={
        steps.length > 1 ? (
          <StepsBar index={stepIndex} total={steps.length} title={t(`setup.steps.${step}`)} />
        ) : null
      }
    >
      <SignedOutForm formRef={validation.formRef} busy={pending} onSubmit={submit}>
        {fields()}
        <SignedOutActions
          error={formError}
          secondary={
            stepIndex > 0 ? (
              <Button
                variant="secondary"
                size="lg"
                iconLeft={<Icon name="arrow-left" size={16} />}
                onClick={() => {
                  goTo(stepIndex - 1);
                }}
              >
                {t("setup.back")}
              </Button>
            ) : undefined
          }
          primary={
            <Button type="submit" size="lg" loading={pending}>
              {!lastStep
                ? t("setup.continue")
                : memberPasskey
                  ? t("setup.member.submitPasskey")
                  : t(submitLabelKeys[details.purpose])}
            </Button>
          }
        />
      </SignedOutForm>
    </SignedOutCard>
  );
}

interface StepsBarProps {
  /** The step shown, from 0. */
  readonly index: number;
  readonly total: number;
  /** The step's name, after the count. */
  readonly title: string;
}

/** The wizard's progress: a segment per step, filled up to the one shown, and its count and name. */
function StepsBar({ index, total, title }: StepsBarProps) {
  const { t } = useTranslation("accounts");
  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden="true" className="flex gap-1.5">
        {Array.from({ length: total }, (_, position) => (
          <span
            // Positions, never reordered.
            key={position}
            className={cn(
              "h-1 flex-1 rounded-full",
              position <= index ? "bg-indicator" : "bg-border-strong",
            )}
          />
        ))}
      </div>
      <p className="m-0 type-label text-muted-foreground">
        {t("setup.stepOf", { step: index + 1, total, title })}
      </p>
    </div>
  );
}

/**
 * The card's heading and the line under it, for the link's purpose and the step. An admin's intro
 * leaves the second factor out when the link enrols none, as in demo mode.
 */
function headingOf(
  details: SetupLinkDetails,
  step: SetupStep,
  secondStep: SecondStep,
  enrolsSecondFactor: boolean,
  t: TFunction<"accounts">,
): { readonly title: string; readonly description: string } {
  if (step === "second-factor") {
    return secondStep === "passkey"
      ? { title: t("setup.passkey.title"), description: t("setup.passkey.intro") }
      : { title: t("setup.authenticator.title"), description: t("setup.authenticator.intro") };
  }
  if (details.purpose === "first-admin") {
    return step === "family"
      ? { title: t("setup.family.title"), description: t("setup.family.intro") }
      : {
          title: t("setup.firstAdmin.title"),
          description: enrolsSecondFactor
            ? t("setup.firstAdmin.intro")
            : t("setup.firstAdmin.introDemo"),
        };
  }
  if (details.purpose === "member") {
    return {
      title: t("setup.member.title", { displayName: details.displayName }),
      description: t("setup.member.intro", { username: details.username }),
    };
  }
  return {
    title: t("setup.adminReset.title"),
    description: enrolsSecondFactor
      ? t("setup.adminReset.intro", { username: details.username })
      : t("setup.adminReset.introDemo", { username: details.username }),
  };
}

/** The last step's button, which sends the set-up. */
const submitLabelKeys = {
  "first-admin": "setup.firstAdmin.submit",
  member: "setup.member.submit",
  "admin-reset": "setup.adminReset.submit",
} as const satisfies Record<SetupLinkDetails["purpose"], string>;
