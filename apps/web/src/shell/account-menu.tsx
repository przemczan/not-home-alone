import type { SignedInMember } from "@nothomealone/contracts";
import {
  Avatar,
  Button,
  Dialog,
  Icon,
  IconButton,
  Menu,
  cn,
  type MenuItem,
  type ThemePreference,
  type UseThemeResult,
} from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useOutboxCount } from "../api/offline/outbox.ts";
import { useSignOut } from "../api/session.ts";
import { membersDestination, settingsDestination } from "./navigation.ts";
import { useLeaveSignedOut } from "./use-leave-signed-out.ts";

/** The signed-in member's account, which the avatar menu is for. */
export interface MemberAccount {
  readonly member: SignedInMember;
  /** Whether Settings opens from the avatar menu (navigation.ts). */
  readonly settingsInAccountMenu: boolean;
  readonly theme: UseThemeResult;
}

interface AccountMenuProps {
  readonly account: MemberAccount;
  /**
   * `avatar`, the avatar alone, for the phone's app bar; `row`, the avatar and the member's name
   * across the side bar's foot.
   */
  readonly trigger: "avatar" | "row";
}

const THEME_PREFERENCES: readonly ThemePreference[] = ["auto", "light", "dark"];

/** The member's avatar menu: their pages, the theme, and signing out. */
export function AccountMenu({ account, trigger }: AccountMenuProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const leave = useLeaveSignedOut();
  const unsentChanges = useOutboxCount();
  // Signing out clears the shopping list's outbox, so changes still waiting are lost.
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const { member, settingsInAccountMenu, theme } = account;

  function signOutNow() {
    signOut.mutate(undefined, {
      onSuccess: (signedOut) => {
        setConfirmingSignOut(false);
        void leave(signedOut);
      },
    });
  }

  const label = t("accountMenu.label", { name: member.displayName });
  const avatar = (
    <Avatar
      name={member.displayName}
      color={member.colour}
      {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
      size="sm"
    />
  );

  const pages = [membersDestination, ...(settingsInAccountMenu ? [settingsDestination] : [])];
  const items: MenuItem[] = [
    ...pages.map((destination): MenuItem => ({
      label: t(destination.labelKey),
      icon: <Icon name={destination.icon} size={14} />,
      onSelect: () => {
        void navigate({ to: destination.path });
      },
    })),
    {
      label: t("accountMenu.profile"),
      icon: <Icon name="user" size={14} />,
      onSelect: () => {
        void navigate({ to: "/account/profile" });
      },
    },
    {
      label: t("accountMenu.signInMethods"),
      icon: <Icon name="key-round" size={14} />,
      onSelect: () => {
        void navigate({ to: "/account/sign-in-methods" });
      },
    },
    {
      label: t("accountMenu.notifications"),
      icon: <Icon name="bell" size={14} />,
      onSelect: () => {
        void navigate({ to: "/account/notifications" });
      },
    },
    {
      label: t("accountMenu.signIns"),
      icon: <Icon name="shield" size={14} />,
      onSelect: () => {
        void navigate({ to: "/account/sign-ins" });
      },
    },
    {
      label: t("accountMenu.sessions"),
      icon: <Icon name="monitor" size={14} />,
      onSelect: () => {
        void navigate({ to: "/account/sessions" });
      },
    },
    { divider: true },
    { heading: t("theme.label") },
    ...THEME_PREFERENCES.map((preference): MenuItem => ({
      label: t(`theme.${preference}`),
      checked: theme.preference === preference,
      onSelect: () => {
        theme.setPreference(preference);
      },
    })),
    { divider: true },
    {
      label: t("signOut"),
      icon: <Icon name="log-out" size={14} />,
      disabled: signOut.isPending,
      onSelect: () => {
        if (unsentChanges > 0) setConfirmingSignOut(true);
        else signOutNow();
      },
    },
  ];

  return (
    <>
      <Menu
        align={trigger === "row" ? "start" : "end"}
        width={220}
        trigger={
          trigger === "row" ? (
            <button
              type="button"
              aria-label={label}
              className={cn(
                "flex h-control-md w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 text-left text-sidebar-foreground",
                "transition-colors duration-fast ease-out hover:bg-accent focus-ring-inset",
              )}
            >
              {avatar}
              <span className="min-w-0 flex-1 truncate type-label">{member.displayName}</span>
              <Icon name="chevrons-up-down" size={14} />
            </button>
          ) : (
            <IconButton label={label} icon={avatar} />
          )
        }
        items={items}
      />
      <Dialog
        open={confirmingSignOut}
        tone="danger"
        title={t("signOutConfirm.title")}
        description={t("signOutConfirm.unsentChangesWillBeLost", { count: unsentChanges })}
        closeLabel={t("signOutConfirm.close")}
        onClose={() => {
          setConfirmingSignOut(false);
        }}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirmingSignOut(false);
              }}
            >
              {t("signOutConfirm.cancel")}
            </Button>
            <Button variant="danger" loading={signOut.isPending} onClick={signOutNow}>
              {t("signOut")}
            </Button>
          </>
        }
      />
    </>
  );
}
