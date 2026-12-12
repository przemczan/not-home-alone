import {
  displayNameSchema,
  problemTypes,
  roles,
  usernameSchema,
  type AddedMember,
  type Role,
  type SignedInMember,
} from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CopyField,
  Input,
  PageHeader,
  RadioGroup,
  useToast,
  type CopyOutcome,
} from "@nothomealone/design-system";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAddMember, useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";

export function MembersPage() {
  const { t } = useTranslation("accounts");
  const session = useSession();
  const members = useMembers();
  const me = session.data?.signedIn === true ? session.data.member : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title={t("members.title")} />
      {members.isError ? <Alert tone="danger">{t("members.loadFailed")}</Alert> : null}
      {members.isSuccess ? (
        <Card padding="none">
          <ul aria-label={t("members.title")} className="m-0 flex list-none flex-col p-0">
            {members.data.members.map((member) => (
              <li
                key={member.id}
                className="flex min-h-row min-w-0 flex-wrap items-center gap-3 border-b border-solid border-border px-4 py-2 last:border-b-0"
              >
                <Avatar name={member.displayName} />
                <span className="min-w-0 flex-1 type-body font-semibold break-words text-fg-1">
                  {member.displayName}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge>{t(`roles.${member.role}`)}</Badge>
                  {member.isAdmin ? <Badge tone="accent">{t("admin")}</Badge> : null}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {me?.role === "parent" ? <AddMemberForm me={me} /> : null}
    </div>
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

  const usernameError =
    checked && !usernameValid
      ? t("validation.username")
      : errorType === problemTypes.usernameTaken
        ? t("usernameTaken")
        : undefined;

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <h2 id={headingId} className="m-0 type-section-title text-fg-1">
        {t("members.add.title")}
      </h2>
      <Card>
        <form onSubmit={submit} noValidate className="flex min-w-0 flex-col gap-4">
          <Input
            label={t("fields.username")}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
            }}
            hint={t("usernameHint")}
            error={usernameError}
          />
          <Input
            label={t("fields.displayName")}
            autoComplete="off"
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
            }}
            error={checked && !displayNameValid ? t("validation.displayName") : undefined}
          />
          {addable.length > 1 ? (
            <RadioGroup
              label={t("fields.role")}
              name="role"
              value={role}
              onChange={(value) => {
                const choice = addable.find((candidate) => candidate === value);
                if (choice !== undefined) setRole(choice);
              }}
              options={addable.map((choice) => ({ value: choice, label: t(`roles.${choice}`) }))}
            />
          ) : (
            <p className="m-0 type-body-sm text-fg-2">{t("members.add.childOnly")}</p>
          )}
          {formError === undefined ? null : <Alert tone="danger">{formError}</Alert>}
          <div>
            <Button type="submit" disabled={addMember.isPending}>
              {t("members.add.submit")}
            </Button>
          </div>
        </form>
      </Card>
      {/* Keyed by the link, so a copy failure never shows against the next member's link. */}
      {added === undefined ? null : <SetupLink key={added.setupLink.url} added={added} />}
    </section>
  );
}

function SetupLink({ added }: { readonly added: AddedMember }) {
  const { t, i18n } = useTranslation("accounts");
  const toast = useToast();
  const [copyFailed, setCopyFailed] = useState(false);
  const { displayName } = added.member;
  const expiresAt = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(added.setupLink.expiresAt));

  function onCopy(outcome: CopyOutcome) {
    setCopyFailed(outcome === "failed");
    if (outcome === "copied") toast.show({ tone: "success", title: t("members.link.copied") });
  }

  return (
    <Card title={<span className="break-words">{t("members.link.title", { displayName })}</span>}>
      <div className="flex min-w-0 flex-col gap-4">
        <p className="m-0 type-body break-words text-fg-2">
          {t("members.link.body", { displayName, expiresAt })}
        </p>
        <CopyField
          label={t("members.link.label")}
          value={added.setupLink.url}
          onCopy={onCopy}
          messages={{
            copy: () => t("members.link.copy"),
            copied: t("members.link.copied"),
            failed: null,
          }}
        />
        {copyFailed ? <Alert tone="danger">{t("members.link.copyFailed")}</Alert> : null}
      </div>
    </Card>
  );
}
