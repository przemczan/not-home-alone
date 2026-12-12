import {
  displayNameSchema,
  problemTypes,
  roles,
  usernameSchema,
  type AddedMember,
  type Role,
  type SignedInMember,
} from "@nothomealone/contracts";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAddMember, useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { TextField } from "../../shell/text-field.tsx";

export function MembersPage() {
  const { t } = useTranslation("accounts");
  const session = useSession();
  const members = useMembers();
  const headingId = useId();
  const me = session.data?.signedIn === true ? session.data.member : undefined;

  return (
    <>
      <h1 id={headingId}>{t("members.title")}</h1>
      {members.isError ? <p role="alert">{t("members.loadFailed")}</p> : null}
      {members.isSuccess ? (
        <ul aria-labelledby={headingId} className="flex list-none flex-col gap-3 p-0">
          {members.data.members.map((member) => (
            <li key={member.id}>
              <span className="font-semibold">{member.displayName}</span>{" "}
              <span>{t(`roles.${member.role}`)}</span>
              {member.isAdmin ? (
                <>
                  {" "}
                  <span className="text-fg-3">{t("admin")}</span>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {me?.role === "parent" ? <AddMemberForm me={me} /> : null}
    </>
  );
}

/** The roles a member may add: an admin a Parent or a Child, any other Parent only a Child. */
export function rolesAddableBy(member: SignedInMember): readonly Role[] {
  if (member.role !== "parent") return [];
  return member.isAdmin ? roles : ["child"];
}

function AddMemberForm({ me }: { readonly me: SignedInMember }) {
  const { t } = useTranslation("accounts");
  const headingId = useId();
  const addMember = useAddMember();
  const addable = rolesAddableBy(me);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("child");
  const [checked, setChecked] = useState(false);
  const [added, setAdded] = useState<AddedMember | undefined>(undefined);

  const usernameValid = usernameSchema.safeParse(username).success;
  const displayNameValid = displayNameSchema.safeParse(displayName).success;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(true);
    // The last link goes as soon as another member is added.
    setAdded(undefined);
    if (!usernameValid || !displayNameValid) return;
    addMember.mutate(
      { username: username.trim(), displayName: displayName.trim(), role },
      {
        onSuccess: (answer) => {
          setAdded(answer);
          setUsername("");
          setDisplayName("");
          setChecked(false);
        },
      },
    );
  }

  const error = addMember.error;
  const errorType = problemTypeOf(error);
  const formError =
    error === null || errorType === problemTypes.usernameTaken
      ? undefined
      : errorType === problemTypes.forbidden
        ? t("members.add.forbidden")
        : errorType === problemTypes.recentSignInRequired
          ? t("members.add.confirmNeeded")
          : t(commonErrorKey(error), { ns: "common" });

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId}>{t("members.add.title")}</h2>
      <form onSubmit={submit} noValidate>
        <TextField
          label={t("fields.username")}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={username}
          onChange={setUsername}
          hint={t("usernameHint")}
          error={
            checked && !usernameValid
              ? t("validation.username")
              : errorType === problemTypes.usernameTaken
                ? t("usernameTaken")
                : undefined
          }
        />
        <TextField
          label={t("fields.displayName")}
          autoComplete="off"
          value={displayName}
          onChange={setDisplayName}
          error={checked && !displayNameValid ? t("validation.displayName") : undefined}
        />
        {addable.length > 1 ? (
          <fieldset className="mb-4 flex flex-col gap-1 border-0 p-0">
            <legend>{t("fields.role")}</legend>
            {addable.map((choice) => (
              <label key={choice}>
                <input
                  type="radio"
                  name="role"
                  value={choice}
                  checked={role === choice}
                  onChange={() => {
                    setRole(choice);
                  }}
                />{" "}
                {t(`roles.${choice}`)}
              </label>
            ))}
          </fieldset>
        ) : (
          <p>{t("members.add.childOnly")}</p>
        )}
        {formError === undefined ? null : <p role="alert">{formError}</p>}
        <button type="submit" disabled={addMember.isPending}>
          {t("members.add.submit")}
        </button>
      </form>
      {/* Keyed by the link, so a "Copied" note never shows against the next member's link. */}
      {added === undefined ? null : <SetupLink key={added.setupLink.url} added={added} />}
    </section>
  );
}

function SetupLink({ added }: { readonly added: AddedMember }) {
  const { t, i18n } = useTranslation("accounts");
  const headingId = useId();
  const fieldId = useId();
  const [copied, setCopied] = useState<"copied" | "failed" | undefined>(undefined);
  const { displayName } = added.member;
  const expiresAt = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(added.setupLink.expiresAt));

  async function copy() {
    try {
      await navigator.clipboard.writeText(added.setupLink.url);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section aria-labelledby={headingId} className="mt-6">
      <h3 id={headingId}>{t("members.link.title", { displayName })}</h3>
      <p>{t("members.link.body", { displayName, expiresAt })}</p>
      <label htmlFor={fieldId}>{t("members.link.label")}</label>
      <input
        id={fieldId}
        readOnly
        value={added.setupLink.url}
        onFocus={(event) => {
          event.target.select();
        }}
      />
      <button
        type="button"
        onClick={() => {
          void copy();
        }}
      >
        {t("members.link.copy")}
      </button>
      <p role="status">
        {copied === "copied"
          ? t("members.link.copied")
          : copied === "failed"
            ? t("members.link.copyFailed")
            : null}
      </p>
    </section>
  );
}
