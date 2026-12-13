import {
  displayNameSchema,
  FAMILY_NAME_MAX_LENGTH,
  familyNameSchema,
  problemTypes,
  usernameSchema,
  type SetupLinkDetails,
} from "@nothomealone/contracts";
import { Alert, Button, Input, PasswordInput, Select } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCompleteSetup, useSetupLink } from "../../api/setup.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { useTokenFromAddress } from "../../shell/fragment-token.ts";
import { usePasswordRevealLabels } from "../../shell/password-reveal-labels.ts";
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

function SetupWithLink({ token }: { readonly token: string }) {
  const { t } = useTranslation("accounts");
  const link = useSetupLink(token);
  const [linkUsedUp, setLinkUsedUp] = useState(false);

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
  return (
    <SetupForm
      token={token}
      details={link.data}
      onLinkUsedUp={() => {
        setLinkUsedUp(true);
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
}

/**
 * A step of setting up: the first admin's account (username, name and password), the family's
 * name and time zone, or only a password for a member added beforehand or a reset admin.
 */
type SetupStep = "account" | "family" | "password";

/**
 * The steps a link goes through, in order; the last one sends the set-up. A later step, such as
 * the admin's second factor, goes in before the family's.
 */
function stepsOf(details: SetupLinkDetails): readonly [SetupStep, ...SetupStep[]] {
  return details.purpose === "first-admin" ? ["account", "family"] : ["password"];
}

function SetupForm({ token, details, onLinkUsedUp }: SetupFormProps) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const completeSetup = useCompleteSetup();
  const revealLabels = usePasswordRevealLabels();
  const steps = stepsOf(details);
  const [stepIndex, setStepIndex] = useState(0);
  const step = steps[stepIndex] ?? steps[0];
  const lastStep = stepIndex === steps.length - 1;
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
    family: familyNameValid && timeZone !== "",
    password: lengthRejection === undefined,
  };

  function goTo(index: number) {
    setStepIndex(index);
    completeSetup.reset();
  }

  function send() {
    const trimmedFamilyName = familyName.trim();
    completeSetup.mutate(
      details.purpose === "first-admin"
        ? {
            token,
            username: username.trim(),
            displayName: displayName.trim(),
            password,
            ...(trimmedFamilyName === "" ? {} : { familyName: trimmedFamilyName }),
            timeZone,
          }
        : { token, password },
      {
        onSuccess: () => {
          void navigate({ to: "/", replace: true });
        },
        onError: (error) => {
          const type = problemTypeOf(error);
          if (type === problemTypes.setupLinkInvalid) onLinkUsedUp();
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCheckedSteps((checked) => new Set([...checked, step]));
    if (!stepValid[step]) return;
    if (lastStep) send();
    else goTo(stepIndex + 1);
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
  const formError =
    error === null ||
    errorType === problemTypes.usernameTaken ||
    errorType === problemTypes.passwordRejected
      ? undefined
      : t(commonErrorKey(error), { ns: "common" });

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
          loading={completeSetup.isPending}
        >
          {lastStep ? t(submitLabelKeys[details.purpose]) : t("setup.continue")}
        </Button>
        {stepIndex > 0 ? (
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            disabled={completeSetup.isPending}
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
