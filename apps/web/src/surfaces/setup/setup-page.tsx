import {
  displayNameSchema,
  FAMILY_NAME_MAX_LENGTH,
  familyNameSchema,
  problemTypes,
  totpCodeSchema,
  usernameSchema,
  type SetupLinkDetails,
} from "@nothomealone/contracts";
import { Alert, Button, Input, PasswordInput, Select } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  useCheckSetupSecondFactor,
  useCompleteSetup,
  useSetupLink,
  useSetupSecondFactor,
  type SetupSecondFactor,
} from "../../api/setup.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useTokenFromAddress } from "../../shell/fragment-token.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
import { RecoveryCodes } from "../../shell/second-factor/recovery-codes.tsx";
import {
  secondFactorFailureOf,
  TotpCodeInput,
  TotpQrCode,
} from "../../shell/second-factor/totp-fields.tsx";
import { SignedOutCard } from "../../shell/signed-out-card.tsx";
import { passwordLengthRejection, passwordRejectionsOf } from "../../shell/password-rules.ts";
import { timeZoneOptions } from "../../shell/time-zones.ts";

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
        <p className="m-0 type-body text-fg-2">{t("setup.checking")}</p>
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
 * authenticator app, the family's name and time zone, or only a password for a member added
 * beforehand or a reset admin.
 */
type SetupStep = "account" | "authenticator" | "family" | "password";

/**
 * The steps a link goes through, in order; the last one sends the set-up. An admin adds their
 * authenticator app before anything else of the family's.
 */
const stepsByPurpose = {
  "first-admin": ["account", "authenticator", "family"],
  "admin-reset": ["password", "authenticator"],
  member: ["password"],
} as const satisfies Record<SetupLinkDetails["purpose"], readonly [SetupStep, ...SetupStep[]]>;

function SetupForm({ token, details, onLinkUsedUp, onRecoveryCodes }: SetupFormProps) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const completeSetup = useCompleteSetup();
  const checkSecondFactor = useCheckSetupSecondFactor();
  const revealLabels = usePasswordRevealLabels();
  const steps: readonly [SetupStep, ...SetupStep[]] = stepsByPurpose[details.purpose];
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex] ?? steps[0];
  const lastStep = stepIndex === steps.length - 1;
  const authenticatorStep = steps.indexOf("authenticator");
  // Started once the member reaches it, so its 15 minutes don't run out on the account step.
  const enrolment = useSetupSecondFactor(
    token,
    authenticatorStep !== -1 && stepIndex >= authenticatorStep,
  );
  const [code, setCode] = useState("");
  // The code the server checked, with the enrolment token to set up with.
  const [confirmed, setConfirmed] = useState<SetupSecondFactor | undefined>(undefined);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [familyName, setFamilyName] = useState(details.familyName ?? "");
  const [timeZone, setTimeZone] = useState(
    details.purpose === "first-admin" ? details.serverTimeZone : "",
  );
  // The steps whose Continue or submit was pressed, whose fields now say what's wrong.
  const [checkedSteps, setCheckedSteps] = useState<ReadonlySet<SetupStep>>(new Set());

  const usernameValid = usernameSchema.safeParse(username).success;
  const displayNameValid = displayNameSchema.safeParse(displayName).success;
  const lengthRejection = passwordLengthRejection(password);
  const familyNameValid = familyNameSchema.safeParse(familyName).success;

  const stepValid: Record<SetupStep, boolean> = {
    account: usernameValid && displayNameValid && lengthRejection === undefined,
    authenticator: enrolment.isSuccess && totpCodeSchema.safeParse(code).success,
    family: familyNameValid && timeZone !== "",
    password: lengthRejection === undefined,
  };

  function goTo(index: number) {
    setStepIndex(index);
    completeSetup.reset();
    checkSecondFactor.reset();
  }

  /** Back to a fresh authenticator app, as the one started has expired. */
  function restartEnrolment() {
    setCode("");
    setConfirmed(undefined);
    void enrolment.refetch();
  }

  function send(secondFactor: SetupSecondFactor | undefined) {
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
        : { token, password, ...withSecondFactor },
      {
        onSuccess: (completed) => {
          if (completed.recoveryCodes === null) void navigate({ to: "/", replace: true });
          else onRecoveryCodes(completed.recoveryCodes);
        },
        onError: (error) => {
          const type = problemTypeOf(error);
          if (type === problemTypes.setupLinkInvalid) onLinkUsedUp();
          // The authenticator app's enrolment ran out: the member scans a new one.
          if (type === problemTypes.secondFactorFailed && authenticatorStep !== -1) {
            restartEnrolment();
            setStepIndex(authenticatorStep);
          }
          // The account's own fields say what the server refused, so the member goes back to them.
          if (type === problemTypes.usernameTaken || type === problemTypes.passwordRejected) {
            const passwordStep = steps.findIndex(
              (candidate) => candidate === "account" || candidate === "password",
            );
            if (passwordStep !== -1) setStepIndex(passwordStep);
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCheckedSteps((checked) => new Set([...checked, step]));
    // The authenticator app couldn't be started: Continue tries again.
    if (step === "authenticator" && enrolment.isError) {
      void enrolment.refetch();
      return;
    }
    if (!stepValid[step]) return;
    if (step !== "authenticator" || !enrolment.isSuccess || confirmed?.code === code) {
      goOn(confirmed);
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
        },
      },
    );
  }

  const checked = checkedSteps.has(step);
  const error = completeSetup.error;
  const errorType = problemTypeOf(error);
  const rejections = passwordRejectionsOf(error);
  const usernameError = checked && !usernameValid ? t("validation.username") : undefined;
  const passwordError =
    checked && lengthRejection !== undefined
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
        : checked && !totpCodeSchema.safeParse(code).success
          ? t("secondFactor.codeRequired")
          : undefined;
  const otherError =
    checkSecondFactor.error !== null && secondFactorFailure === undefined
      ? checkSecondFactor.error
      : enrolment.isError && step === "authenticator"
        ? enrolment.error
        : error;
  const formError =
    otherError === null ||
    errorType === problemTypes.usernameTaken ||
    errorType === problemTypes.passwordRejected ||
    errorType === problemTypes.secondFactorFailed
      ? undefined
      : t(commonErrorKey(otherError), { ns: "common" });

  const passwordField = (
    <PasswordInput
      label={t("fields.password")}
      autoComplete="new-password"
      revealLabels={revealLabels}
      value={password}
      onChange={(event) => {
        setPassword(event.target.value);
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
            }}
            error={checked && !displayNameValid ? t("validation.displayName") : undefined}
          />
          {passwordField}
        </>
      );
    }
    if (step === "authenticator") {
      if (!enrolment.isSuccess) {
        return enrolment.isError ? null : (
          <p className="m-0 type-body text-fg-2">{t("setup.authenticator.starting")}</p>
        );
      }
      return (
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
      );
    }
    if (step === "family") {
      return (
        <>
          <Input
            label={t("setup.family.name.label")}
            autoComplete="off"
            value={familyName}
            onChange={(event) => {
              setFamilyName(event.target.value);
            }}
            hint={t("setup.family.name.hint", { max: FAMILY_NAME_MAX_LENGTH })}
            error={
              checked && !familyNameValid
                ? t("setup.family.name.tooLong", { max: FAMILY_NAME_MAX_LENGTH })
                : undefined
            }
          />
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
    return passwordField;
  }

  const heading = headingOf(details, step, t);

  if (problemTypeOf(enrolment.error) === problemTypes.setupLinkInvalid) {
    return <Message title={t("setup.invalid.title")} body={t("setup.invalid.body")} />;
  }
  return (
    <SignedOutCard
      title={heading.title}
      description={heading.description}
      familyName={details.familyName ?? undefined}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {steps.length > 1 ? (
          <p className="m-0 type-body-sm text-fg-2">
            {t("setup.stepOf", { step: stepIndex + 1, count: steps.length })}
          </p>
        ) : null}
        {fields()}
        {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
        <Button
          type="submit"
          variant="accent"
          size="lg"
          fullWidth
          loading={completeSetup.isPending || checkSecondFactor.isPending}
        >
          {lastStep ? t(submitLabelKeys[details.purpose]) : t("setup.continue")}
        </Button>
        {stepIndex > 0 ? (
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            disabled={completeSetup.isPending || checkSecondFactor.isPending}
            onClick={() => {
              goTo(stepIndex - 1);
            }}
          >
            {t("setup.back")}
          </Button>
        ) : null}
      </form>
    </SignedOutCard>
  );
}

/** The card's heading and the line under it, for the link's purpose and the step. */
function headingOf(
  details: SetupLinkDetails,
  step: SetupStep,
  t: TFunction<"accounts">,
): { readonly title: string; readonly description: string } {
  if (step === "authenticator") {
    return { title: t("setup.authenticator.title"), description: t("setup.authenticator.intro") };
  }
  if (details.purpose === "first-admin") {
    return step === "family"
      ? { title: t("setup.family.title"), description: t("setup.family.intro") }
      : { title: t("setup.firstAdmin.title"), description: t("setup.firstAdmin.intro") };
  }
  if (details.purpose === "member") {
    return {
      title: t("setup.member.title", { displayName: details.displayName }),
      description: t("setup.member.intro", { username: details.username }),
    };
  }
  return {
    title: t("setup.adminReset.title"),
    description: t("setup.adminReset.intro", { username: details.username }),
  };
}

/** The last step's button, which sends the set-up. */
const submitLabelKeys = {
  "first-admin": "setup.firstAdmin.submit",
  member: "setup.member.submit",
  "admin-reset": "setup.adminReset.submit",
} as const satisfies Record<SetupLinkDetails["purpose"], string>;
