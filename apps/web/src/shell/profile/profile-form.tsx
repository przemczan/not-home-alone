import {
  displayNameSchema,
  problemTypes,
  usernameSchema,
  type MemberColour,
  type OwnProfileChange,
  type Profile,
} from "@nothomealone/contracts";
import { isLanguage, languages } from "@nothomealone/translations";
import { Alert, Button, Card, Input, Select, useToast } from "@nothomealone/design-system";
import type { TFunction } from "i18next";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useInstance } from "../../api/instance.ts";
import { useUpdateMemberProfile, useUpdateOwnProfile } from "../../api/profile.ts";
import { commonErrorKey, problemTypeOf } from "../errors.ts";
import { AvatarField } from "./avatar-field.tsx";
import {
  BirthdayField,
  checkBirthday,
  draftOf,
  sameBirthday,
  type BirthdayDraft,
} from "./birthday-field.tsx";
import { ColourField } from "./colour-field.tsx";
import { EmailForm } from "./email-form.tsx";

/**
 * A member's profile (docs/accounts-and-access/decisions/0013-profile-and-avatar.md): the avatar,
 * then the name, username, colour and birthday, saved together. The member's own has their
 * language and email too, which only they change; a managed member's is theirs by `memberId`.
 */
export function ProfileForm({
  profile,
  memberId,
}: {
  readonly profile: Profile;
  /** The managed member's id; left out for the member's own profile. */
  readonly memberId?: string | undefined;
}) {
  const [colour, setColour] = useState<MemberColour>(profile.colour);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <AvatarField profile={profile} colour={colour} memberId={memberId} />
      <DetailsForm profile={profile} memberId={memberId} colour={colour} onColour={setColour} />
      {memberId === undefined ? <EmailForm profile={profile} /> : null}
    </div>
  );
}

interface DetailsFormProps {
  readonly profile: Profile;
  readonly memberId: string | undefined;
  readonly colour: MemberColour;
  readonly onColour: (colour: MemberColour) => void;
}

/** The language select's value for "the family's default". */
const DEFAULT_LANGUAGE = "";

function DetailsForm({ profile, memberId, colour, onColour }: DetailsFormProps) {
  const { t } = useTranslation("accounts");
  const toast = useToast();
  const own = memberId === undefined;
  const updateOwn = useUpdateOwnProfile();
  const updateMember = useUpdateMemberProfile(memberId ?? "");
  const update = own ? updateOwn : updateMember;
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [birthday, setBirthday] = useState<BirthdayDraft>(() => draftOf(profile.birthday));
  const [language, setLanguage] = useState<string>(profile.language ?? DEFAULT_LANGUAGE);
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
    if (colour !== profile.colour) change.colour = colour;
    if (!sameBirthday(newBirthday, profile.birthday)) change.birthday = newBirthday;
    const newLanguage = isLanguage(language) ? language : null;
    if (own && newLanguage !== profile.language) change.language = newLanguage;
    return change;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
    <Card title={t("profile.details.title")}>
      <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
        <Input
          label={t("fields.displayName")}
          autoComplete="off"
          value={displayName}
          onChange={(event) => {
            setDisplayName(event.target.value);
          }}
          error={checked && !displayNameValid ? t("validation.displayName") : undefined}
        />
        <Input
          label={t("fields.username")}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
          }}
          hint={t("profile.usernameHint")}
          error={usernameError}
        />
        {own ? <LanguageField value={language} onChange={setLanguage} /> : null}
        <ColourField value={colour} onChange={onColour} />
        <BirthdayField draft={birthday} onChange={setBirthday} checked={checked} today={today} />
        {update.error === null || errorType === problemTypes.usernameTaken ? null : (
          <Alert tone="danger">{detailsError(update.error, t)}</Alert>
        )}
        <div>
          <Button type="submit" loading={update.isPending}>
            {t("profile.save")}
          </Button>
        </div>
      </form>
    </Card>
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
    <Select
      label={t("profile.language.label")}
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
