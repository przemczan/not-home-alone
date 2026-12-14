import type { Birthday, Member, SignedInMember } from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Card,
  DescriptionList,
  Icon,
  PageHeader,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { formatBirthday, turningAge } from "../../shell/profile/birthday.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { sectionsFor } from "./member-sections.tsx";
import { MemberBadges } from "./member-badges.tsx";

/**
 * Members › one member: who they are, and the one place where whoever may manage them does so.
 * Each section shows only to a viewer who may act in it (member-sections.tsx).
 */
export function MemberPage({
  memberId,
  surfaces,
}: {
  readonly memberId: string;
  /** The modules' web surfaces, which name the modules in the permissions. */
  readonly surfaces: readonly WebSurface[];
}) {
  const { t } = useTranslation("accounts");
  const session = useSession();
  const members = useMembers();
  const viewer = session.data?.signedIn === true ? session.data.member : undefined;
  const backLink = <BackLink />;

  if (members.isError) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {backLink}
        <Alert tone="danger">{t("members.loadFailed")}</Alert>
      </div>
    );
  }
  if (!members.isSuccess || viewer === undefined) return backLink;
  // A removed member's page is gone, as the server answers for their every route.
  const member = members.data.members.find(
    (candidate) => candidate.id === memberId && candidate.state !== "removed",
  );
  if (member === undefined) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {backLink}
        <Alert tone="danger">{t("member.notFound")}</Alert>
      </div>
    );
  }
  return <MemberDetails viewer={viewer} member={member} surfaces={surfaces} backLink={backLink} />;
}

function MemberDetails({
  viewer,
  member,
  surfaces,
  backLink,
}: {
  readonly viewer: SignedInMember;
  readonly member: Member;
  readonly surfaces: readonly WebSurface[];
  readonly backLink: ReactNode;
}) {
  const { t } = useTranslation("accounts");
  const sections = sectionsFor(viewer, member);
  const self = viewer.id === member.id;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        eyebrow={backLink}
        title={
          <span className="flex min-w-0 items-center gap-3">
            {/* The name beside it says who it is; the avatar is decoration here. */}
            <span aria-hidden="true" className="grid flex-none">
              <Avatar
                name={member.displayName}
                color={member.colour}
                {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
              />
            </span>
            <span className="min-w-0 break-words">{member.displayName}</span>
          </span>
        }
        description={t("member.username", { username: member.username })}
      >
        <MemberBadges member={member} />
      </PageHeader>
      {member.birthday === null ? null : <BirthdayDetails birthday={member.birthday} />}
      {sections.map(({ key, Component }) => (
        <Component key={key} viewer={viewer} member={member} surfaces={surfaces} />
      ))}
      {sections.length === 0 ? (
        <p className="m-0 type-body text-muted-foreground">
          {self ? t("member.nothingForSelf") : t("member.nothingToManage")}
        </p>
      ) : null}
    </div>
  );
}

/** The member's birthday, which every member sees, with the age they turn when the year is known. */
function BirthdayDetails({ birthday }: { readonly birthday: Birthday }) {
  const { t, i18n } = useTranslation("accounts");
  const [today] = useState(() => new Date());
  const age = turningAge(birthday, today);
  const date = formatBirthday(birthday, i18n.language);
  return (
    <Card>
      <DescriptionList
        items={[
          {
            label: t("profile.birthday.label"),
            value:
              age === undefined
                ? date
                : t("member.birthdayTurning", {
                    date,
                    turns: t("profile.birthday.turns", { count: age }),
                  }),
          },
        ]}
      />
    </Card>
  );
}

/** Back to all the members: a 44px-high link with an arrow. */
function BackLink() {
  const { t } = useTranslation("accounts");
  return (
    <Link
      to="/members"
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-muted-foreground no-underline hover:text-foreground focus-visible:shadow-focus"
    >
      <Icon name="arrow-left" size={16} />
      {t("member.backToMembers")}
    </Link>
  );
}
