import type { SignedInMember } from "@nothomealone/contracts";
import {
  Alert,
  ToastProvider,
  cn,
  useTheme,
  type UseThemeResult,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { LiveUpdatesClientFactory } from "../api/live-updates-client.ts";
import { useInstance } from "../api/instance.ts";
import { useModules } from "../api/modules.ts";
import { useSession } from "../api/session.ts";
import { webPushQueryKey } from "../api/web-push.ts";
import { SecondFactorBanner, settingsPathPrefix, signInMethodsPath } from "./admin-gate.tsx";
import { AppHeader } from "./app-header.tsx";
import { BottomBar } from "./bottom-bar.tsx";
import { ConfirmSignInDialog } from "./confirm-sign-in-dialog.tsx";
import { guardRedirect, joinPath, newPasswordPath, setupPath, signInPath } from "./guard.ts";
import { useLanguage } from "./i18n.ts";
import { LiveUpdatesProvider } from "./live-updates-provider.tsx";
import { navigationFor } from "./navigation.ts";
import { reconcile } from "./push-device.ts";
import { ShownThemeContext } from "./shown-theme.ts";
import { SideBar } from "./side-bar.tsx";
import { SsoConfirmErrorToast } from "./sso-confirm-error.tsx";
import { forgetSsoJoinDraft } from "./sso-join-draft.ts";
import { useUnreadCounts } from "./unread-counts.tsx";
import { visibleSurfaces, type WebSurface } from "./surfaces.ts";
import { SIDE_BAR_QUERY, useMediaQuery } from "./use-media-query.ts";

const standalonePaths: readonly string[] = [signInPath, setupPath, joinPath, newPasswordPath];

export interface RootLayoutProps {
  readonly surfaces: readonly WebSurface[];
  /** Makes the tab's live-updates client; tests give a fake. */
  readonly createLiveUpdatesClient?: LiveUpdatesClientFactory | undefined;
}

/**
 * The frame of every page, which keeps its data live; `surfaces` are the modules' web surfaces,
 * put in by the router. Signed in, it adds the navigation: the bottom bar on phones, the side bar
 * from 768px. Phone styles come first; wider layouts only from `md` and `lg` (decision 0003).
 */
export function RootLayout({ surfaces, createLiveUpdatesClient }: RootLayoutProps) {
  const { t } = useTranslation();
  const instance = useInstance();
  const session = useSession();
  // The member's own language, or the family's default while they follow it or are signed out.
  const ownLanguage = session.data?.signedIn === true ? session.data.member.language : null;
  useLanguage(ownLanguage ?? instance.data?.defaultLanguage);
  const location = useLocation();
  // Here, not in the avatar menu, so Auto follows the system while signed out too.
  const theme = useTheme();

  const redirect =
    session.data === undefined
      ? undefined
      : guardRedirect(session.data, location.pathname, location.href);
  // Sign-in, set-up, joining and replacing a one-time password stand alone, without the avatar
  // menu and the navigation.
  const standalone = standalonePaths.includes(location.pathname);
  const member = session.data?.signedIn === true && !standalone ? session.data.member : undefined;
  // Only a signed-in member learns the family's name (product decision 0016).
  const familyName =
    session.data?.signedIn === true ? (session.data.family.name ?? undefined) : undefined;
  const signedIn = session.data?.signedIn === true;

  useEffect(() => {
    // Joining with a provider signed the member in: what /join kept for a failed join can go.
    if (signedIn) forgetSsoJoinDraft();
  }, [signedIn]);

  const queryClient = useQueryClient();
  useEffect(() => {
    if (!signedIn) return;
    // Once per sign-in, and per load while signed in: this device's push subscription may be one
    // the server no longer knows, or made with a key it no longer has.
    void reconcile().then(() => queryClient.invalidateQueries({ queryKey: webPushQueryKey }));
  }, [signedIn, queryClient]);

  function page() {
    if (!instance.isSuccess || !session.isSuccess) return null;
    if (redirect === undefined) return <Outlet />;
    if (redirect.to === "/setup") return <Navigate to="/setup" replace />;
    if (redirect.to === "/account/new-password") {
      return <Navigate to="/account/new-password" replace />;
    }
    return (
      <Navigate
        to="/sign-in"
        search={redirect.next === undefined ? {} : { next: redirect.next }}
        replace
      />
    );
  }

  const content = (
    <>
      {instance.isError || session.isError ? (
        <Alert tone="danger" className="mb-4">
          {t("serverUnreachable")}
        </Alert>
      ) : null}
      {page()}
    </>
  );

  return (
    <LiveUpdatesProvider surfaces={surfaces} createClient={createLiveUpdatesClient}>
      <ShownThemeContext value={theme.theme}>
        <ToastProvider>
          {/* Signed in, from md the frame is the viewport's height and only <main> scrolls beside the side bar. */}
          <div className={cn("flex min-h-dvh flex-col", member !== undefined && "md:h-dvh")}>
            {member === undefined ? (
              <>
                <AppHeader familyName={familyName} />
                <main className="flex-1 pr-safe pl-safe">
                  <div className="p-4 md:p-page">{content}</div>
                </main>
              </>
            ) : (
              <SignedInFrame
                member={member}
                familyName={familyName}
                surfaces={surfaces}
                theme={theme}
              >
                {content}
              </SignedInFrame>
            )}
          </div>
          <ConfirmSignInDialog />
          {signedIn ? <SsoConfirmErrorToast /> : null}
        </ToastProvider>
      </ShownThemeContext>
    </LiveUpdatesProvider>
  );
}

interface SignedInFrameProps {
  readonly member: SignedInMember;
  readonly familyName: string | undefined;
  readonly surfaces: readonly WebSurface[];
  readonly theme: UseThemeResult;
  readonly children: ReactNode;
}

/** The header with the avatar menu, the one main navigation for the width, and the page. */
function SignedInFrame({ member, familyName, surfaces, theme, children }: SignedInFrameProps) {
  const modules = useModules();
  const shown = modules.isSuccess ? visibleSurfaces(surfaces, modules.data.modules) : [];
  // An admin without a second factor still finds Settings, where each page says to add one.
  const navigation = navigationFor(shown, member.isAdmin);
  const pathname = useLocation({ select: (location) => location.pathname });
  const unreadCounts = useUnreadCounts(navigation.sideBar);
  // One main navigation at a time: two would give screen readers two "Main" landmarks.
  const wide = useMediaQuery(SIDE_BAR_QUERY);

  return (
    <>
      <AppHeader
        familyName={familyName}
        account={{ member, settingsInAccountMenu: navigation.settingsInAccountMenu, theme }}
      />
      <div className="flex flex-1 md:min-h-0">
        {wide && <SideBar destinations={navigation.sideBar} unreadCounts={unreadCounts} />}
        <main className="min-w-0 flex-1 pr-safe pb-safe-bottom-bar pl-safe md:overflow-y-auto md:pb-0">
          <div className="p-4 pb-0 md:p-page lg:mx-auto lg:max-w-content">
            {/* Sign-in methods and each Settings page say so themselves, in place of the banner. */}
            {member.secondFactorEnrolmentRequired &&
            pathname !== signInMethodsPath &&
            !pathname.startsWith(settingsPathPrefix) ? (
              <SecondFactorBanner recoveryCodesRequired={member.recoveryCodesRequired} />
            ) : null}
            {children}
          </div>
        </main>
      </div>
      {!wide && <BottomBar navigation={navigation} unreadCounts={unreadCounts} />}
    </>
  );
}
