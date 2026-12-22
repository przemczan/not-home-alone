import {
  DEFAULT_INVITATION_LIFETIME_IN_DAYS,
  displayNameSchema,
  emailAddressSchema,
  invitationLifetimesInDays,
  problemTypes,
  roles,
  usernameSchema,
  type AddedMember,
  type CreatedInvitation,
  type InvitationLifetimeInDays,
  type Role,
  type SignedInMember,
} from "@nothomealone/contracts";
import {
  Alert,
  Field,
  FieldGroup,
  FormDialog,
  Input,
  RadioGroup,
  SegmentedControl,
  Select,
} from "@nothomealone/design-system";
import { isLanguage, languages } from "@nothomealone/translations";
import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useInstance } from "../../api/instance.ts";
import { useCreateInvitation, type NewInvitation } from "../../api/invitations.ts";
import { useAddMember } from "../../api/members.ts";
import { actsAsAdmin } from "../../shell/acts-as-admin.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { InvitationLinkDialog, SetupLinkDialog } from "./link-dialog.tsx";
import { mayInvite } from "./permissions.ts";

/** How someone joins: by an invitation link they use themselves, or an account made for them. */
export type AddWay = "invite" | "create";

/** The roles a member may add: an admin a Parent or a Child, any other Parent only a Child. */
export function rolesAddableBy(member: SignedInMember): readonly Role[] {
  if (member.role !== "parent") return [];
  return actsAsAdmin(member) ? roles : ["child"];
}

/** The roles as the choices list them: Child first, as it is picked to begin with. */
const roleChoices: readonly Role[] = ["child", "parent"];

/** What the dialog made, whose link it then shows. */
type Made =
  | { readonly way: "invite"; readonly invitation: CreatedInvitation }
  | { readonly way: "create"; readonly added: AddedMember };

/**
 * Add member: one form for both ways in, a dialog from 768px and a bottom sheet below. An admin
 * picks the way first; any other Parent only creates a Child's account. Once saved, the link to
 * hand over takes the dialog's place, and only Done closes it. Mount it only while open, so each
 * opening starts empty.
 */
export function AddMemberDialog({
  me,
  initialWay,
  onClose,
}: {
  readonly me: SignedInMember;
  /** The way picked when it opens, for an admin who may choose. */
  readonly initialWay: AddWay;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("accounts");
  const canInvite = mayInvite(me);
  const [way, setWay] = useState<AddWay>(canInvite ? initialWay : "create");
  const invite = useInviteForm();
  const create = useCreateForm(me);
  const [made, setMade] = useState<Made | undefined>(undefined);

  if (made?.way === "invite") {
    return <InvitationLinkDialog created={made.invitation} onDone={onClose} />;
  }
  if (made?.way === "create") {
    return (
      <SetupLinkDialog
        displayName={made.added.member.displayName}
        link={made.added.setupLink}
        onDone={onClose}
      />
    );
  }

  const form = way === "invite" ? invite : create;
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("members.add.title")}
      primary={{ label: form.submitLabel, loading: form.pending }}
      cancelLabel={t("members.confirm.cancel")}
      closeLabel={t("members.confirm.close")}
      error={form.error === undefined ? null : <Alert tone="danger">{form.error}</Alert>}
      onSubmit={() => {
        if (way === "invite") {
          invite.submit((invitation) => {
            setMade({ way, invitation });
          });
        } else {
          create.submit((added) => {
            setMade({ way, added });
          });
        }
      }}
    >
      {canInvite ? (
        <RadioGroup
          label={t("members.add.way.label")}
          name="add-way"
          value={way}
          onChange={(value) => {
            if (value === "invite" || value === "create") setWay(value);
          }}
          options={[
            {
              value: "invite",
              label: t("members.add.way.invite"),
              description: t("members.add.way.inviteHint"),
            },
            {
              value: "create",
              label: t("members.add.way.create"),
              description: t("members.add.way.createHint"),
            },
          ]}
        />
      ) : null}
      {way === "invite" ? invite.fields : create.fields}
    </FormDialog>
  );
}

/** One way's part of the form: its fields, its submit, and what the server answered. */
interface WayForm<Answer> {
  readonly fields: ReactNode;
  readonly submitLabel: string;
  readonly pending: boolean;
  /** The server's error for the form as a whole; one about a field shows under it instead. */
  readonly error: string | undefined;
  readonly submit: (onMade: (answer: Answer) => void) => void;
}

/** The email language select's value for "the family's default", which sends none. */
const FAMILY_LANGUAGE = "";

function useInviteForm(): WayForm<CreatedInvitation> {
  const { t } = useTranslation("accounts");
  const createInvitation = useCreateInvitation();
  const instance = useInstance();
  const [role, setRole] = useState<Role>("child");
  const [lifetime, setLifetime] = useState<InvitationLifetimeInDays>(
    DEFAULT_INVITATION_LIFETIME_IN_DAYS,
  );
  const [email, setEmail] = useState("");
  const [language, setLanguage] = useState<string>(FAMILY_LANGUAGE);
  const [checked, setChecked] = useState(false);

  const trimmedEmail = email.trim().toLowerCase();
  const emailValid = trimmedEmail === "" || emailAddressSchema.safeParse(trimmedEmail).success;
  const familyLanguage = instance.data?.defaultLanguage;

  const error = createInvitation.error;
  const errorType = problemTypeOf(error);
  const emailError =
    (checked && !emailValid) || errorType === problemTypes.validationFailed
      ? t("members.invitations.emailInvalid")
      : undefined;
  return {
    submitLabel: t("members.invitations.submit"),
    pending: createInvitation.isPending,
    error:
      error === null || errorType === problemTypes.validationFailed
        ? undefined
        : errorType === problemTypes.forbidden
          ? t("members.invitations.forbidden")
          : errorType === problemTypes.recentSignInRequired
            ? t("members.invitations.confirmNeeded")
            : t(commonErrorKey(error), { ns: "common" }),
    submit: (onMade) => {
      setChecked(true);
      if (!emailValid) return;
      const invitation: NewInvitation = {
        role,
        lifetimeInDays: lifetime,
        ...(trimmedEmail === "" ? {} : { email: trimmedEmail }),
        ...(isLanguage(language) ? { language } : {}),
      };
      createInvitation.mutate(invitation, { onSuccess: onMade });
    },
    fields: (
      <FieldGroup legend={t("members.add.groups.invitation")}>
        <ChoiceField
          label={t("members.invitations.role")}
          hint={t("members.invitations.roleHint")}
          value={role}
          options={roleChoices.map((choice) => ({ value: choice, label: t(`roles.${choice}`) }))}
          onChange={(value) => {
            const choice = roleChoices.find((candidate) => candidate === value);
            if (choice !== undefined) setRole(choice);
          }}
        />
        <ChoiceField
          label={t("members.invitations.lifetime")}
          value={String(lifetime)}
          options={invitationLifetimesInDays.map((days) => ({
            value: String(days),
            label: t("members.invitations.days", { count: days }),
          }))}
          onChange={(value) => {
            const choice = invitationLifetimesInDays.find((days) => String(days) === value);
            if (choice !== undefined) setLifetime(choice);
          }}
        />
        <Field
          label={t("members.invitations.email")}
          optional={t("members.invitations.emailOptional")}
          hint={t("members.invitations.emailHint")}
          width="lg"
          error={emailError}
        >
          <Input
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              // The server's verdict was on the address as it was.
              if (createInvitation.isError) createInvitation.reset();
            }}
          />
        </Field>
        <Field label={t("members.invitations.language")} width="md">
          <Select
            value={language}
            onChange={setLanguage}
            options={[
              {
                value: FAMILY_LANGUAGE,
                label:
                  familyLanguage === undefined
                    ? t("profile.language.familyDefault")
                    : t("profile.language.familyDefaultNamed", {
                        language: t(`languages.${familyLanguage}`, { ns: "common" }),
                      }),
              },
              ...languages.map((choice) => ({
                value: choice,
                label: t(`languages.${choice}`, { ns: "common" }),
              })),
            ]}
          />
        </Field>
      </FieldGroup>
    ),
  };
}

function useCreateForm(me: SignedInMember): WayForm<AddedMember> {
  const { t } = useTranslation("accounts");
  const addMember = useAddMember();
  const addable = rolesAddableBy(me);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("child");
  const [checked, setChecked] = useState(false);

  const usernameValid = usernameSchema.safeParse(username).success;
  const displayNameValid = displayNameSchema.safeParse(displayName).success;

  const error = addMember.error;
  const errorType = problemTypeOf(error);
  const usernameError =
    checked && !usernameValid
      ? t("validation.username")
      : errorType === problemTypes.usernameTaken
        ? t("usernameTaken")
        : undefined;

  return {
    submitLabel: t("members.add.submit"),
    pending: addMember.isPending,
    error:
      error === null || errorType === problemTypes.usernameTaken
        ? undefined
        : errorType === problemTypes.forbidden
          ? t("members.add.forbidden")
          : errorType === problemTypes.recentSignInRequired
            ? t("members.add.confirmNeeded")
            : t(commonErrorKey(error), { ns: "common" }),
    submit: (onMade) => {
      setChecked(true);
      if (!usernameValid || !displayNameValid) return;
      addMember.mutate(
        { username: username.trim(), displayName: displayName.trim(), role },
        { onSuccess: onMade },
      );
    },
    fields: (
      <FieldGroup legend={t("members.add.groups.account")}>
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
          hint={t("usernameHint")}
          error={usernameError}
        >
          <Input
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              // The server's verdict was on the username as it was.
              if (errorType === problemTypes.usernameTaken) addMember.reset();
            }}
          />
        </Field>
        {addable.length > 1 ? (
          <ChoiceField
            label={t("fields.role")}
            value={role}
            options={roleChoices
              .filter((choice) => addable.includes(choice))
              .map((choice) => ({ value: choice, label: t(`roles.${choice}`) }))}
            onChange={(value) => {
              const choice = addable.find((candidate) => candidate === value);
              if (choice !== undefined) setRole(choice);
            }}
          />
        ) : (
          <p className="m-0 type-body-sm text-muted-foreground">{t("members.add.childOnly")}</p>
        )}
      </FieldGroup>
    ),
  };
}

/** A labelled SegmentedControl, with an optional hint under it. */
function ChoiceField({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (value: string) => void;
}) {
  const labelId = useId();
  const hintId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={labelId} className="type-label text-foreground">
        {label}
      </span>
      <SegmentedControl
        aria-labelledby={labelId}
        {...(hint === undefined ? {} : { "aria-describedby": hintId })}
        options={[...options]}
        value={value}
        onChange={onChange}
      />
      {hint === undefined ? null : (
        <p id={hintId} className="m-0 type-body-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
