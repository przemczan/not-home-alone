import {
  displayNameSchema,
  isCustomMemberColour,
  problemTypes,
  shownMemberColour,
  usernameSchema,
  type ShownMemberColour,
  type OwnProfileChange,
  type Profile,
} from "@nothomealone/contracts";
import { isLanguage, languages } from "@nothomealone/translations";
import { Alert, Button, Card, Field, Input, Select, useToast } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useId, useState, type ReactNode, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useInstance } from "../../api/instance.ts";
import { useUpdateMemberProfile, useUpdateOwnProfile } from "../../api/profile.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../errors.ts";
import { timeZoneOptions } from "../time-zones.ts";
import { AvatarField } from "./avatar-field.tsx";
import {
  BirthdayField,
  checkBirthday,
  draftOf,
  sameBirthday,
  type BirthdayDraft,
} from "./birthday-field.tsx";
import { ColourField } from "./colour-field.tsx";
import { EmailCard } from "./email-form.tsx";

/**
 * A member's profile (docs/accounts-and-access/decisions/0013-profile-and-avatar.md) as cards that
 * each save on their own: the photo, applied at once, then the details (name, username, colour and
 * birthday). The member's own has their language and time zone, and their email, too, which only
 * they change; a managed member's is theirs by `memberId`.
 */
export function ProfileForm({
  profile,
  memberId,
}: {
  readonly profile: Profile;
  /** The managed member's id; left out for the member's own profile. */
  readonly memberId?: string | undefined;
}) {
  // Shared by the photo and the details, so the initials follow the colour before it is saved.
  const [colour, setColour] = useState<ShownMemberColour>(shownMemberColour(profile));
  return (
    <>
      <AvatarField profile={profile} colour={colour} memberId={memberId} />
      <DetailsCard profile={profile} memberId={memberId} colour={colour} onColour={setColour} />
      {memberId === undefined ? (
        <>
          <LanguageCard profile={profile} />
          <EmailCard profile={profile} />
        </>
      ) : null}
    </>
  );
}

interface SavingCardProps {
  readonly title: string;
  /** True while the card saves: Save shows a spinner and the fields are read-only. */
  readonly saving: boolean;
  readonly onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  /** The fields, then the server's error. */
  readonly children: ReactNode;
}

/**
 * One card of the profile that saves on its own (spec.md › Forms): its fields, and "Save changes"
 * on the right of the card's foot. A save that works shows a toast, which the caller raises.
 */
function SavingCard({ title, saving, onSubmit, children }: SavingCardProps) {
  const { t } = useTranslation("accounts");
  const formId = useId();
  return (
    <Card
      title={title}
      footer={
        <div className="flex justify-end">
          <Button type="submit" form={formId} loading={saving}>
            {t("profile.save")}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) onSubmit(event);
        }}
      >
        <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          {children}
        </fieldset>
      </form>
    </Card>
  );
}

interface DetailsCardProps {
  readonly profile: Profile;
  readonly memberId: string | undefined;
  readonly colour: ShownMemberColour;
  readonly onColour: (colour: ShownMemberColour) => void;
}

/** The name, username, colour and birthday, saved together. */
function DetailsCard({ profile, memberId, colour, onColour }: DetailsCardProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const own = memberId === undefined;
  const updateOwn = useUpdateOwnProfile();
  const updateMember = useUpdateMemberProfile(memberId ?? "");
  const update = own ? updateOwn : updateMember;
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [birthday, setBirthday] = useState<BirthdayDraft>(() => draftOf(profile.birthday));
  const [checked, setChecked] = useState(false);
  // Read once, so the age shown doesn't change while the form is open.
  const [today] = useState(() => new Date());

  const usernameValid = usernameSchema.safeParse(username).success;
  const displayNameValid = displayNameSchema.safeParse(displayName).success;
  const birthdayCheck = checkBirthday(birthday, today);

  /** The fields that differ from the saved profile; the server keeps every other one. */
  function changes(newBirthday: Profile["birthday"]): OwnProfileChange {
    const change: OwnProfileChange = {};
    if (displayName.trim() !== profile.displayName) change.displayName = displayName.trim();
    if (username.trim().toLowerCase() !== profile.username) change.username = username.trim();
    if (colour !== shownMemberColour(profile)) {
      // One of the eight: the server clears a custom colour unless the same change sets one.
      if (isCustomMemberColour(colour)) change.customColour = colour;
      else change.colour = colour;
    }
    if (!sameBirthday(newBirthday, profile.birthday)) change.birthday = newBirthday;
    return change;
  }

  function submit() {
    setChecked(true);
    update.reset();
    if (!usernameValid || !displayNameValid || "problem" in birthdayCheck) return;
    const change = changes(birthdayCheck.birthday);
    const saved = () => {
      setChecked(false);
      toast.show({ tone: "success", title: t("profile.saved") });
    };
    if (Object.keys(change).length === 0) {
      saved();
      return;
    }
    if (own) updateOwn.mutate(change, { onSuccess: saved });
    else updateMember.mutate(change, { onSuccess: saved });
  }

  const errorType = problemTypeOf(update.error);
  const usernameError =
    checked && !usernameValid
      ? t("validation.username")
      : errorType === problemTypes.usernameTaken
        ? t("usernameTaken")
        : undefined;

  return (
    <SavingCard title={t("profile.details.title")} saving={update.isPending} onSubmit={submit}>
      <Field
        label={t("fields.displayName")}
        width="lg"
        error={checked && !displayNameValid ? t("validation.displayName") : undefined}
      >
        <Input
          autoComplete="off"
          value={displayName}
          onChange={(event) => {
            setDisplayName(event.target.value);
          }}
        />
      </Field>
      <Field
        label={t("fields.username")}
        width="lg"
        hint={t("profile.usernameHint")}
        error={usernameError}
      >
        <Input
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
          }}
        />
      </Field>
      <ColourField custom value={colour} onChange={onColour} />
      <BirthdayField draft={birthday} onChange={setBirthday} checked={checked} today={today} />
      {update.error === null || errorType === problemTypes.usernameTaken ? null : (
        <Alert tone="danger">{detailsError(update.error, t)}</Alert>
      )}
    </SavingCard>
  );
}

/** The language select's value for "the family's default". */
const DEFAULT_LANGUAGE = "";

/** The time zone select's value for "the family's", which the member then follows. */
const FAMILY_TIME_ZONE = "";

/**
 * The member's own language and time zone, saved together. It sends the same profile change as
 * the details, with only these two fields, so the server keeps the rest as they are.
 */
function LanguageCard({ profile }: { readonly profile: Profile }) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const update = useUpdateOwnProfile();
  const [language, setLanguage] = useState<string>(profile.language ?? DEFAULT_LANGUAGE);
  const [timeZone, setTimeZone] = useState<string>(profile.timeZone ?? FAMILY_TIME_ZONE);

  function saved() {
    toast.show({ tone: "success", title: t("profile.saved") });
  }

  function submit() {
    update.reset();
    const change: OwnProfileChange = {};
    const newLanguage = isLanguage(language) ? language : null;
    if (newLanguage !== profile.language) change.language = newLanguage;
    const newTimeZone = timeZone === FAMILY_TIME_ZONE ? null : timeZone;
    if (newTimeZone !== profile.timeZone) change.timeZone = newTimeZone;
    if (Object.keys(change).length === 0) {
      saved();
      return;
    }
    update.mutate(change, { onSuccess: saved });
  }

  return (
    <SavingCard title={t("profile.languageAndZone")} saving={update.isPending} onSubmit={submit}>
      <LanguageField value={language} onChange={setLanguage} />
      <TimeZoneField value={timeZone} onChange={setTimeZone} />
      {update.error === null ? null : <Alert tone="danger">{detailsError(update.error, t)}</Alert>}
    </SavingCard>
  );
}

/** The member's language, or the family's default, which they then follow. */
function LanguageField({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (language: string) => void;
}) {
  const { t } = useTranslation("accounts");
  const instance = useInstance();
  const familyLanguage = instance.data?.defaultLanguage;
  return (
    <Field label={t("profile.language.label")} width="md">
      <Select
        value={value}
        onChange={onChange}
        options={[
          {
            value: DEFAULT_LANGUAGE,
            label:
              familyLanguage === undefined
                ? t("profile.language.familyDefault")
                : t("profile.language.familyDefaultNamed", {
                    language: t(`languages.${familyLanguage}`, { ns: "common" }),
                  }),
          },
          ...languages.map((language) => ({
            value: language,
            label: t(`languages.${language}`, { ns: "common" }),
          })),
        ]}
      />
    </Field>
  );
}

/** This device's time zone, as the browser has it; undefined when it gives none. */
function deviceTimeZone(): string | undefined {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone === "" ? undefined : zone;
}

/**
 * The member's time zone, which their quiet hours and reminders follow, or the family's. When this
 * device is in another zone than the one chosen, a link button under it offers it.
 */
function TimeZoneField({
  value,
  onChange,
}: {
  readonly value: string;
  readonly onChange: (timeZone: string) => void;
}) {
  const { t } = useTranslation("accounts");
  const session = useSession();
  const familyZone = session.data?.signedIn === true ? session.data.family.timeZone : undefined;
  // Read once: the device's zone doesn't change while the form is open.
  const [device] = useState(deviceTimeZone);
  const effective = value === FAMILY_TIME_ZONE ? familyZone : value;
  const suggest = device !== undefined && effective !== undefined && device !== effective;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Field label={t("profile.timeZone.label")} hint={t("profile.timeZone.hint")} width="lg">
        <Select
          value={value}
          onChange={onChange}
          options={[
            {
              value: FAMILY_TIME_ZONE,
              label:
                familyZone === undefined
                  ? t("profile.timeZone.family")
                  : t("profile.timeZone.familyNamed", { zone: familyZone.replaceAll("_", " ") }),
            },
            ...timeZoneOptions(value),
          ]}
        />
      </Field>
      {suggest ? (
        <div>
          {/* A link's look, a button's job: it fills the field, and the card's Save sends it. */}
          <button
            type="button"
            className="inline-flex min-h-control-md cursor-pointer items-center border-0 bg-transparent p-0 text-left type-body-sm text-indicator underline hover:text-foreground"
            onClick={() => {
              onChange(device);
            }}
          >
            {t("profile.timeZone.useDevice", { zone: device.replaceAll("_", " ") })}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Why saving the profile failed, but for a taken username, which shows at its field. */
function detailsError(error: Error, t: TFunction<"accounts">): string {
  switch (problemTypeOf(error)) {
    case problemTypes.validationFailed:
      return t("profile.errors.invalid");
    case problemTypes.forbidden:
      return t("profile.errors.forbidden");
    case problemTypes.notFound:
      return t("member.errors.notFound");
    default:
      return t(commonErrorKey(error), { ns: "common" });
  }
}
