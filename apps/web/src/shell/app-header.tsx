import { Logo } from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { AccountMenu, type MemberAccount } from "./account-menu.tsx";
import { NotificationsBell } from "./notifications-bell.tsx";

interface AppHeaderProps {
  /**
   * The family's name (docs/product/decisions/0016-family-name.md), set in Settings › Family;
   * the full logo shows without one.
   */
  readonly familyName?: string | undefined;
  /** The signed-in member's avatar menu; none while signed out. */
  readonly account?: MemberAccount | undefined;
}

/**
 * The 56px app bar: on phones, the family link, and, signed in, the notifications bell and the
 * member's avatar menu; signed out, at every width. From 768px a signed-in member has the
 * side bar instead (spec.md › Header).
 */
export function AppHeader({ familyName, account }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-sticky border-0 border-b border-solid border-border bg-card pt-safe pr-safe pl-safe">
      <div className="flex h-topbar items-center gap-3 px-4 md:px-8">
        <FamilyLink familyName={familyName} />
        {account !== undefined && (
          <div className="flex flex-none items-center gap-1">
            <NotificationsBell />
            <AccountMenu account={account} trigger="avatar" />
          </div>
        )}
      </div>
    </header>
  );
}

/**
 * The mark and the family name, or the full logo without one, linking home: the app bar's and the
 * side bar's first item.
 */
export function FamilyLink({ familyName }: { readonly familyName: string | undefined }) {
  return (
    <Link
      to="/"
      className="flex min-h-control-md min-w-0 flex-1 items-center gap-2.5 text-foreground no-underline hover:text-foreground"
    >
      {familyName === undefined ? (
        <Logo />
      ) : (
        <>
          {/* The family name names the link; the mark beside it is decoration here. */}
          <span aria-hidden="true" className="grid flex-none">
            <Logo variant="mark" />
          </span>
          <span className="min-w-0 truncate type-section-title">{familyName}</span>
        </>
      )}
    </Link>
  );
}
