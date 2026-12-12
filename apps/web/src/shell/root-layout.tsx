import type { Session } from "@nothomealone/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useInstance } from "../api/instance.ts";
import { forgetMember, useSession, useSignOut } from "../api/session.ts";
import { ConfirmSignInDialog } from "./confirm-sign-in-dialog.tsx";
import { guardRedirect } from "./guard.ts";
import { useLanguage } from "./i18n.ts";

export function RootLayout() {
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
    <>
      <header className="shell-header">
        <Link to="/" className="shell-brand">
          {t("appName")}
        </Link>
        {session.data?.signedIn === true ? (
          <MemberMenu displayName={session.data.member.displayName} />
        ) : null}
      </header>
      <main className="shell-main">
        {instance.isError || session.isError ? <p role="alert">{t("serverUnreachable")}</p> : null}
        {page()}
      </main>
      <ConfirmSignInDialog />
    </>
  );
}

function MemberMenu({ displayName }: { readonly displayName: string }) {
  const { t } = useTranslation();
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
        <Link to="/members">{t("nav.members")}</Link>
      </nav>
      <span className="shell-member">{displayName}</span>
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
