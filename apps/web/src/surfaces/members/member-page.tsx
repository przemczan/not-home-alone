import type { Member, SignedInMember } from "@nothomealone/contracts";
import { Alert, Avatar, Icon, PageHeader } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { sectionsFor } from "./member-sections.tsx";
import { MemberBadges } from "./member-badges.tsx";

/**
 * Members › one member: who they are, and the one place where whoever may manage them does so.
 * Each section shows only to a viewer who may act in it (member-sections.tsx).
 */
export function MemberPage({ memberId }: { readonly memberId: string }) {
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
  const member = members.data.members.find((candidate) => candidate.id === memberId);
  if (member === undefined) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {backLink}
        <Alert tone="danger">{t("member.notFound")}</Alert>
      </div>
    );
  }
  return <MemberDetails viewer={viewer} member={member} backLink={backLink} />;
}

function MemberDetails({
  viewer,
  member,
  backLink,
}: {
  readonly viewer: SignedInMember;
  readonly member: Member;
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
              <Avatar name={member.displayName} />
            </span>
            <span className="min-w-0 break-words">{member.displayName}</span>
          </span>
        }
        description={t("member.username", { username: member.username })}
      >
        <MemberBadges member={member} />
      </PageHeader>
      {sections.map(({ key, Component }) => (
        <Component key={key} viewer={viewer} member={member} />
      ))}
      {sections.length === 0 ? (
        <p className="m-0 type-body text-fg-2">
          {self ? t("member.nothingForSelf") : t("member.nothingToManage")}
        </p>
      ) : null}
    </div>
  );
}

/** Back to all the members: a 44px-high link with an arrow. */
function BackLink() {
  const { t } = useTranslation("accounts");
  return (
    <Link
      to="/members"
      className="inline-flex min-h-control-md items-center gap-1.5 type-label text-fg-2 no-underline hover:text-fg-1 focus-visible:shadow-focus"
    >
      <Icon name="arrow-left" size={16} />
      {t("member.backToMembers")}
    </Link>
  );
}
