import { shownMemberColour, type Member, type SignedInMember } from "@nothomealone/contracts";
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  PageHeader,
  PageLayout,
  TabPanel,
  Tabs,
} from "@nothomealone/design-system";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useInvitations } from "../../api/invitations.ts";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { AddMemberDialog, rolesAddableBy, type AddWay } from "./add-member-dialog.tsx";
import { InvitationsTab } from "./invitations-tab.tsx";
import { MemberBadges } from "./member-badges.tsx";
import { membersHref, shownTab, type MembersTab } from "./paths.ts";
import { mayInvite } from "./permissions.ts";

const tabsId = "members-tabs";

/**
 * Members: the family on one tab and, for an admin, the open invitations on another (`?tab=`).
 * Every Parent adds members from the header, in a dialog.
 */
export function MembersPage({ tab }: { readonly tab: string | undefined }) {
  const { t } = useTranslation("accounts");
  const navigate = useNavigate();
  const session = useSession();
  const members = useMembers();
  const me = session.data?.signedIn === true ? session.data.member : undefined;
  const canInvite = me !== undefined && mayInvite(me);
  const invitations = useInvitations(canInvite);
  const tabs: readonly MembersTab[] = canInvite ? ["members", "invitations"] : ["members"];
  const current = shownTab(tab, tabs) ?? "members";
  const [adding, setAdding] = useState<AddWay | undefined>(undefined);
  const canAdd = me !== undefined && rolesAddableBy(me).length > 0;
  const family = members.data?.members.filter((member) => member.state !== "removed") ?? [];

  function openAdd() {
    setAdding(current === "invitations" ? "invite" : "create");
  }

  return (
    <PageLayout>
      <PageHeader
        title={t("members.title")}
        actions={
          canAdd ? (
            <Button iconLeft={<Icon name="user-plus" size={14} />} onClick={openAdd}>
              {t("members.add.action")}
            </Button>
          ) : null
        }
      >
        {tabs.length > 1 ? (
          <Tabs
            id={tabsId}
            aria-label={t("members.title")}
            moreLabel={t("tabs.more", { ns: "common" })}
            value={current}
            onChange={(value) => {
              const picked = tabs.find((candidate) => candidate === value);
              if (picked !== undefined) void navigate({ href: membersHref(picked), replace: true });
            }}
            tabs={[
              { value: "members", label: t("members.tabs.members") },
              {
                value: "invitations",
                label: t("members.tabs.invitations"),
                ...(invitations.isSuccess ? { count: invitations.data.invitations.length } : {}),
              },
            ]}
          />
        ) : null}
      </PageHeader>
      <MembersTabPanel tabbed={tabs.length > 1} value={current}>
        {current === "invitations" ? (
          <InvitationsTab
            invitations={invitations}
            members={family}
            onInvite={() => {
              setAdding("invite");
            }}
          />
        ) : members.isPending ? (
          <Card padding="none">
            <LoadingState label={t("members.loading")} />
          </Card>
        ) : members.isError ? (
          <ErrorState
            title={t("members.loadFailed")}
            description={t("members.loadFailedHint")}
            retryLabel={t("members.tryAgain")}
            retrying={members.isFetching}
            onRetry={() => {
              void members.refetch();
            }}
          />
        ) : (
          <MembersList family={family} me={me} {...(canAdd ? { onAdd: openAdd } : {})} />
        )}
      </MembersTabPanel>
      {adding === undefined || me === undefined ? null : (
        <AddMemberDialog
          me={me}
          initialWay={adding}
          onClose={() => {
            setAdding(undefined);
          }}
        />
      )}
    </PageLayout>
  );
}

/** The selected tab's panel; without a tab bar, the content alone. */
function MembersTabPanel({
  tabbed,
  value,
  children,
}: {
  readonly tabbed: boolean;
  readonly value: MembersTab;
  readonly children: ReactNode;
}) {
  return tabbed ? (
    <TabPanel tabsId={tabsId} value={value} className="flex min-w-0 flex-col gap-4">
      {children}
    </TabPanel>
  ) : (
    <div className="flex min-w-0 flex-col gap-4">{children}</div>
  );
}

function MembersList({
  family,
  me,
  onAdd,
}: {
  readonly family: readonly Member[];
  readonly me: SignedInMember | undefined;
  /** Opens Add member, for a viewer who may add one. */
  readonly onAdd?: () => void;
}) {
  const { t } = useTranslation("accounts");
  const onlyMe = family.length === 1 && family[0]?.id === me?.id;
  return (
    <>
      <Card padding="none">
        <ul aria-label={t("members.title")} className="m-0 flex list-none flex-col p-0">
          {family.map((member) => (
            <li key={member.id} className="border-b border-solid border-border last:border-b-0">
              <MemberRow member={member} you={member.id === me?.id} />
            </li>
          ))}
        </ul>
      </Card>
      {onlyMe ? (
        <EmptyState
          icon="users"
          title={t("members.onlyYou.title")}
          description={t("members.onlyYou.body")}
          {...(onAdd === undefined
            ? {}
            : {
                action: (
                  <Button iconLeft={<Icon name="user-plus" size={14} />} onClick={onAdd}>
                    {t("members.add.action")}
                  </Button>
                ),
              })}
        />
      ) : null}
    </>
  );
}

/** One member: the whole row is the link to their page. Below 768px the badges sit under the name. */
function MemberRow({ member, you }: { readonly member: Member; readonly you: boolean }) {
  const { t } = useTranslation("accounts");
  return (
    <Link
      to="/members/$memberId"
      params={{ memberId: member.id }}
      className="flex min-h-row min-w-0 items-center gap-3 px-4 py-3 text-foreground no-underline hover:bg-accent focus-ring-inset"
    >
      {/* The name beside it says who it is; the avatar is decoration here. */}
      <span aria-hidden="true" className="grid flex-none">
        <Avatar
          size="lg"
          name={member.displayName}
          color={shownMemberColour(member)}
          {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 md:flex-row md:items-center md:gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="min-w-0 truncate type-body font-semibold">{member.displayName}</span>
            {you ? (
              <span className="flex-none type-body-sm text-subtle-foreground">
                {t("members.you")}
              </span>
            ) : null}
          </span>
          <span className="truncate type-body-sm text-subtle-foreground">
            {t("member.username", { username: member.username })}
          </span>
        </span>
        <MemberBadges member={member} />
      </span>
      <Icon name="chevron-right" size={16} className="flex-none text-subtle-foreground" />
    </Link>
  );
}
