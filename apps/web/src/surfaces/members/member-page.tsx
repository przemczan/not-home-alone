import {
  shownMemberColour,
  type Birthday,
  type Member,
  type SignedInMember,
} from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Card,
  ErrorState,
  LoadingState,
  PageHeader,
  PageLayout,
  TabPanel,
  Tabs,
} from "@nothomealone/design-system";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { BackLink as ShellBackLink } from "../../shell/back-link.tsx";
import { formatBirthday, turningAge } from "../../shell/profile/birthday.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { sectionsFor, tabsFor } from "./member-sections.tsx";
import { MemberBadges } from "./member-badges.tsx";
import { memberHref, shownTab } from "./paths.ts";

const tabsId = "member-tabs";

/**
 * Members › one member: who they are, and the one place where whoever may manage them does so.
 * Its sections are grouped into tabs (`?tab=`); each shows only to a viewer who may act in it, and
 * a tab only with a section to show (member-sections.tsx).
 */
export function MemberPage({
  memberId,
  tab,
  surfaces,
}: {
  readonly memberId: string;
  /** The tab asked for; the first one shown when the viewer can't see it. */
  readonly tab: string | undefined;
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
      <PageLayout>
        {backLink}
        <ErrorState
          title={t("members.loadFailed")}
          description={t("members.loadFailedHint")}
          retryLabel={t("members.tryAgain")}
          retrying={members.isFetching}
          onRetry={() => {
            void members.refetch();
          }}
        />
      </PageLayout>
    );
  }
  if (!members.isSuccess || viewer === undefined) {
    return (
      <PageLayout>
        {backLink}
        <Card padding="none">
          <LoadingState label={t("members.loading")} />
        </Card>
      </PageLayout>
    );
  }
  // A removed member's page is gone, as the server answers for their every route.
  const member = members.data.members.find(
    (candidate) => candidate.id === memberId && candidate.state !== "removed",
  );
  if (member === undefined) {
    return (
      <PageLayout>
        {backLink}
        <Alert tone="danger">{t("member.notFound")}</Alert>
      </PageLayout>
    );
  }
  return (
    <MemberDetails
      viewer={viewer}
      member={member}
      tab={tab}
      surfaces={surfaces}
      backLink={backLink}
    />
  );
}

function MemberDetails({
  viewer,
  member,
  tab,
  surfaces,
  backLink,
}: {
  readonly viewer: SignedInMember;
  readonly member: Member;
  readonly tab: string | undefined;
  readonly surfaces: readonly WebSurface[];
  readonly backLink: ReactNode;
}) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const sections = sectionsFor(viewer, member);
  const tabs = tabsFor(sections);
  const current = shownTab(tab, tabs);
  const self = viewer.id === member.id;

  return (
    <PageLayout>
      <PageHeader
        back={backLink}
        leading={
          // The name beside it says who it is; the avatar is decoration here.
          <span aria-hidden="true" className="grid">
            <Avatar
              size="xl"
              name={member.displayName}
              color={shownMemberColour(member)}
              {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
            />
          </span>
        }
        title={member.displayName}
        details={<MemberSummary member={member} />}
      >
        {current === undefined ? null : (
          <Tabs
            id={tabsId}
            aria-label={member.displayName}
            moreLabel={t("tabs.more", { ns: "common" })}
            value={current}
            onChange={(value) => {
              const picked = tabs.find((candidate) => candidate === value);
              if (picked !== undefined) {
                void navigate({ href: memberHref(member.id, picked), replace: true });
              }
            }}
            tabs={tabs.map((value) => ({ value, label: t(`member.tabs.${tabLabels[value]}`) }))}
          />
        )}
      </PageHeader>
      {current === undefined ? (
        <Card variant="sunken">
          <div className="flex min-w-0 flex-col items-start gap-3">
            <p className="m-0 type-body text-muted-foreground">
              {self ? t("member.nothingForSelf") : t("member.nothingToManage")}
            </p>
            {self ? (
              <RouterButtonLink to="/account/profile" variant="secondary">
                {t("member.openAccount")}
              </RouterButtonLink>
            ) : null}
          </div>
        </Card>
      ) : (
        <TabPanel tabsId={tabsId} value={current} className="flex min-w-0 flex-col gap-4">
          {sections
            .filter((section) => section.tab === current)
            .map(({ key, Component }) => (
              <Component key={key} viewer={viewer} member={member} surfaces={surfaces} />
            ))}
          {self && current === "access" ? (
            <p className="m-0 type-body-sm text-muted-foreground">
              {t("member.nothingForSelf")}{" "}
              <Link
                to="/account/profile"
                className="relative cursor-pointer text-indicator underline hit-area hover:text-foreground"
              >
                {t("member.openAccount")}
              </Link>
            </p>
          ) : null}
        </TabPanel>
      )}
    </PageLayout>
  );
}

/** The tabs' keys under `member.tabs`. */
const tabLabels = {
  profile: "profile",
  permissions: "permissions",
  "sign-in": "signIn",
  access: "access",
} as const;

/** Who the member is, for every viewer: @username, birthday and badges. */
function MemberSummary({ member }: { readonly member: Member }) {
  const { t } = useTranslation("accounts");
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 type-body-sm text-muted-foreground">
        <span>{t("member.username", { username: member.username })}</span>
        {member.birthday === null ? null : <BirthdayLine birthday={member.birthday} />}
      </p>
      <MemberBadges member={member} />
    </div>
  );
}

/** The member's birthday, which every member sees, with the age they turn when the year is known. */
function BirthdayLine({ birthday }: { readonly birthday: Birthday }) {
  const { t, i18n } = useTranslation("accounts");
  const [today] = useState(() => new Date());
  const age = turningAge(birthday, today);
  const date = formatBirthday(birthday, i18n.language);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="sr-only">{t("profile.birthday.label")}: </span>
      {age === undefined
        ? date
        : t("member.birthdayTurning", { date, turns: t("profile.birthday.turns", { count: age }) })}
    </span>
  );
}

/** Back to all the members: the shell's 44px back button. */
function BackLink() {
  const { t } = useTranslation("accounts");
  return <ShellBackLink to="/members" label={t("member.backToMembers")} />;
}
