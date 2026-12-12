import type { Session, SignedInMember } from "@nothomealone/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import type { LiveUpdatesClientFactory } from "../api/live-updates-client.ts";
import { useInstance } from "../api/instance.ts";
import { useModules } from "../api/modules.ts";
import { forgetMember, useSession, useSignOut } from "../api/session.ts";
import { ConfirmSignInDialog } from "./confirm-sign-in-dialog.tsx";
import { guardRedirect } from "./guard.ts";
import { useLanguage } from "./i18n.ts";
import { LiveUpdatesProvider } from "./live-updates-provider.tsx";
import { surfacePath, visibleSurfaces, type WebSurface } from "./surfaces.ts";

export interface RootLayoutProps {
  readonly surfaces: readonly WebSurface[];
  /** Makes the tab's live-updates client; tests give a fake. */
  readonly createLiveUpdatesClient?: LiveUpdatesClientFactory | undefined;
}

/**
 * The frame of every page, which keeps its data live; `surfaces` are the modules' web surfaces,
 * put in by the router.
 */
export function RootLayout({ surfaces, createLiveUpdatesClient }: RootLayoutProps) {
  const { t } = useTranslation();
  const instance = useInstance();
  useLanguage(instance.data?.defaultLanguage);
  const session = useSession();
  const location = useLocation();

  const redirect =
    session.data === undefined
      ? undefined
      : guardRedirect(session.data, location.pathname, location.href);

  function page() {
    if (!instance.isSuccess || !session.isSuccess) return null;
    if (redirect === undefined) return <Outlet />;
    if (redirect.to === "/setup") return <Navigate to="/setup" replace />;
    return (
      <Navigate
        to="/sign-in"
        search={redirect.next === undefined ? {} : { next: redirect.next }}
        replace
      />
    );
  }

  return (
    <LiveUpdatesProvider surfaces={surfaces} createClient={createLiveUpdatesClient}>
      <header className="shell-header">
        <Link to="/" className="shell-brand">
          {t("appName")}
        </Link>
        {session.data?.signedIn === true ? (
          <MemberMenu member={session.data.member} surfaces={surfaces} />
        ) : null}
      </header>
      <main className="shell-main">
        {instance.isError || session.isError ? <p role="alert">{t("serverUnreachable")}</p> : null}
        {page()}
      </main>
      <ConfirmSignInDialog />
    </LiveUpdatesProvider>
  );
}

interface MemberMenuProps {
  readonly member: SignedInMember;
  readonly surfaces: readonly WebSurface[];
}

function MemberMenu({ member, surfaces }: MemberMenuProps) {
  const { t } = useTranslation();
  const modules = useModules();
  const shown = modules.isSuccess ? visibleSurfaces(surfaces, modules.data.modules) : [];
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const signOut = useSignOut();

  async function leave(signedOut: Session) {
    // Off the page first, so it never shows to the signed-out caller.
    await navigate({ to: "/sign-in" });
    forgetMember(queryClient, signedOut);
  }

  return (
    <>
      <nav aria-label={t("nav.label")} className="shell-nav">
        <Link to="/">{t("nav.home")}</Link>
        {shown.map((surface) => (
          <Link key={surface.key} to={surfacePath(surface)}>
            {t(surface.navLabelKey)}
          </Link>
        ))}
        <Link to="/members">{t("nav.members")}</Link>
        {member.isAdmin ? <Link to="/settings/modules">{t("nav.settings")}</Link> : null}
      </nav>
      <span className="shell-member">{member.displayName}</span>
      <button
        type="button"
        disabled={signOut.isPending}
        onClick={() => {
          signOut.mutate(undefined, {
            onSuccess: (signedOut) => {
              void leave(signedOut);
            },
          });
        }}
      >
        {t("signOut")}
      </button>
    </>
  );
}
