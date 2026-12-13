import type { SignedInMember } from "@nothomealone/contracts";
import {
  Avatar,
  Icon,
  IconButton,
  Logo,
  Menu,
  PRODUCT_NAME,
  type MenuItem,
  type ThemePreference,
  type UseThemeResult,
} from "@nothomealone/design-system";
import { Link, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useSignOut } from "../api/session.ts";
import { membersDestination, settingsDestination } from "./navigation.ts";
import { NotificationsBell } from "./notifications-bell.tsx";
import { useLeaveSignedOut } from "./use-leave-signed-out.ts";

export interface AppHeaderAccount {
  readonly member: SignedInMember;
  /** Whether Settings opens from the avatar menu (navigation.ts). */
  readonly settingsInAccountMenu: boolean;
  readonly theme: UseThemeResult;
}

interface AppHeaderProps {
  /**
   * The family's name (docs/product/decisions/0016-family-name.md), set in Settings › Family;
   * "NotHomeAlone" without one.
   */
  readonly familyName?: string | undefined;
  /** The signed-in member's avatar menu; none while signed out. */
  readonly account?: AppHeaderAccount | undefined;
}

/**
 * The top of every page: the mark, the family name, and, signed in, the notifications bell and the
 * member's avatar menu.
 */
export function AppHeader({ familyName, account }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-sticky border-0 border-b border-solid border-border bg-surface pt-safe pr-safe pl-safe">
      <div className="flex h-topbar items-center gap-3 px-4 md:px-page">
        <Link
          to="/"
          className="flex min-h-control-md min-w-0 flex-1 items-center gap-2.5 text-fg-1 no-underline hover:text-fg-1"
        >
          {/* The family name names the link; the mark beside it is decoration here. */}
          <span aria-hidden="true" className="grid flex-none">
            <Logo variant="mark" size={32} />
          </span>
          <span className="min-w-0 truncate type-section-title">{familyName ?? PRODUCT_NAME}</span>
        </Link>
        {account !== undefined && (
          <div className="flex flex-none items-center gap-1">
            <NotificationsBell />
            <AccountMenu account={account} />
          </div>
        )}
      </div>
    </header>
  );
}

const THEME_PREFERENCES: readonly ThemePreference[] = ["auto", "light", "dark"];

function AccountMenu({ account }: { readonly account: AppHeaderAccount }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const leave = useLeaveSignedOut();
  const { member, settingsInAccountMenu, theme } = account;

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
        signOut.mutate(undefined, {
          onSuccess: (signedOut) => {
            void leave(signedOut);
          },
        });
      },
    },
  ];

  return (
    <Menu
      align="end"
      width={220}
      trigger={
        <IconButton
          label={t("accountMenu.label", { name: member.displayName })}
          icon={
            <Avatar
              name={member.displayName}
              color={member.colour}
              {...(member.avatarUrl === null ? {} : { src: member.avatarUrl })}
              size="sm"
            />
          }
        />
      }
      items={items}
    />
  );
}
