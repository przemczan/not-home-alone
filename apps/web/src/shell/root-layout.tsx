import type { SignedInMember } from "@nothomealone/contracts";
import {
  Alert,
  Icon,
  PageNoticeProvider,
  ToastProvider,
  cn,
  useMediaQuery,
  useTheme,
  type UseThemeResult,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation, useMatches } from "@tanstack/react-router";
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
import {
  appSignInPath,
  connectAssistantPath,
  confirmEmailPath,
  guardRedirect,
  joinPath,
  newPasswordPath,
  setupPath,
  signInPath,
} from "./guard.ts";
import { useLanguage } from "./i18n.ts";
import { LiveUpdatesProvider } from "./live-updates-provider.tsx";
import { navigationFor } from "./navigation.ts";
import { reconcile } from "./push-device.ts";
import { SideBar } from "./side-bar.tsx";
import { SsoConfirmErrorToast } from "./sso-confirm-error.tsx";
import { forgetSsoJoinDraft } from "./sso-join-draft.ts";
import { ItemActionsProvider } from "./item-actions/item-actions-context.tsx";
import { useUnreadCounts } from "./unread-counts.tsx";
import { visibleSurfaces, type WebSurface } from "./surfaces.ts";
import { SIDE_BAR_QUERY } from "./side-bar-query.ts";
import { useOnline } from "./use-online.ts";
import { useOutboxSender } from "./use-outbox-sender.ts";

const standalonePaths: readonly string[] = [
  signInPath,
  setupPath,
  joinPath,
  newPasswordPath,
  appSignInPath,
  connectAssistantPath,
  confirmEmailPath,
];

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
  // Sign-in, set-up, joining, replacing a one-time password, confirming the app's sign-in,
  // connecting an assistant and confirming an email stand alone, without the avatar menu and the navigation.
  const standalone = standalonePaths.includes(location.pathname);
  const member = session.data?.signedIn === true && !standalone ? session.data.member : undefined;
  // Only a signed-in member learns the family's name (product decision 0016).
  const familyName =
    session.data?.signedIn === true ? (session.data.family.name ?? undefined) : undefined;
  const signedIn = session.data?.signedIn === true;
  const online = useOnline();
  const fullScreenOnPhone = useStaticFlag("fullScreenOnPhone");
  const ownFooterOnPhone = useStaticFlag("ownFooterOnPhone");
  useOutboxSender();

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
    // Their data, not their success: a copy restored offline shows though reading it again failed.
    if (instance.data === undefined || session.data === undefined) return null;
    if (redirect === undefined) return <Outlet />;
    if (redirect.to === "/setup") return <Navigate to="/setup" replace />;
    if (redirect.to === "/account/new-password") {
      // A restored offline copy may still ask for a password the member has since chosen: the
      // server's answer, being read again now, decides, or the page asked for would be lost.
      if (session.isFetching) return null;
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

  // Offline, not reaching the server is expected: a quiet word says so instead of an alert.
  const content = (
    <>
      {/* On every page, signed out too, so nobody takes a demo for a family's own instance
          (docs/accounts-and-access/decisions/0028-demo-mode.md). */}
      {instance.data?.demoMode === true ? (
        <Alert tone="warning" className="mb-4">
          {t("demoMode")}
        </Alert>
      ) : null}
      {online ? (
        instance.isError || session.isError ? (
          <Alert tone="danger" className="mb-4">
            {t("serverUnreachable")}
          </Alert>
        ) : null
      ) : (
        <p
          role="status"
          className="m-0 mb-4 flex items-center gap-1.5 type-body-sm text-subtle-foreground"
        >
          <Icon name="wifi-off" size={14} />
          {t("offline")}
        </p>
      )}
      {page()}
    </>
  );

  return (
    <LiveUpdatesProvider surfaces={surfaces} createClient={createLiveUpdatesClient}>
      <ToastProvider>
        <ItemActionsProvider surfaces={surfaces}>
          {/* Signed in, from md the frame is the viewport's height and only <main> scrolls beside the side bar. */}
          <div
            className={cn(
              "flex min-h-dvh flex-col",
              member !== undefined && (fullScreenOnPhone ? "h-dvh" : "md:h-dvh"),
            )}
          >
            {member === undefined ? (
              <>
                {/* Signed out, or on a page standing alone, the bar shows the full logo, never the family's name. */}
                <AppHeader />
                <main className="flex flex-1 flex-col pr-safe pl-safe">
                  <div className="flex flex-1 flex-col p-4 md:p-page">{content}</div>
                </main>
              </>
            ) : (
              <SignedInFrame
                member={member}
                familyName={familyName}
                surfaces={surfaces}
                theme={theme}
                fullScreenOnPhone={fullScreenOnPhone}
                ownFooterOnPhone={ownFooterOnPhone}
              >
                {content}
              </SignedInFrame>
            )}
          </div>
        </ItemActionsProvider>
        <ConfirmSignInDialog />
        {signedIn ? <SsoConfirmErrorToast /> : null}
      </ToastProvider>
    </LiveUpdatesProvider>
  );
}

/** Whether the page open asks for a change to the frame (StaticDataRouteOption in surfaces.ts). */
function useStaticFlag(flag: "fullScreenOnPhone" | "ownFooterOnPhone"): boolean {
  return useMatches({
    select: (matches) => matches.some((match) => match.staticData[flag] === true),
  });
}

interface SignedInFrameProps {
  readonly member: SignedInMember;
  readonly familyName: string | undefined;
  readonly surfaces: readonly WebSurface[];
  readonly theme: UseThemeResult;
  /** On phones, the page alone: no app bar, no bottom bar, and only its own parts scroll. */
  readonly fullScreenOnPhone: boolean;
  /** On phones, no bottom bar: the page's footer takes its place. */
  readonly ownFooterOnPhone: boolean;
  readonly children: ReactNode;
}

/**
 * The frame for the width, and the page: on phones the app bar on top and the bottom bar; from
 * 768px the side bar alone, which holds what the app bar would (spec.md › Header).
 */
function SignedInFrame({
  member,
  familyName,
  surfaces,
  theme,
  fullScreenOnPhone,
  ownFooterOnPhone,
  children,
}: SignedInFrameProps) {
  const modules = useModules();
  // As the gate: the modules kept in the offline copy show the navigation offline too.
  const shown = modules.data === undefined ? [] : visibleSurfaces(surfaces, modules.data.modules);
  // An admin without a second factor still finds Settings, where each page says to add one.
  const navigation = navigationFor(shown, member.isAdmin);
  const pathname = useLocation({ select: (location) => location.pathname });
  const unreadCounts = useUnreadCounts(navigation.sideBar);
  // One main navigation at a time: two would give screen readers two "Main" landmarks.
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const account = { member, theme };

  return (
    <>
      {!wide && !fullScreenOnPhone && <AppHeader familyName={familyName} account={account} />}
      <div className={cn("flex flex-1", fullScreenOnPhone ? "min-h-0" : "md:min-h-0")}>
        {wide && (
          <SideBar
            familyName={familyName}
            account={account}
            destinations={navigation.sideBar}
            bottomDestinations={navigation.sideBarBottom}
            unreadCounts={unreadCounts}
          />
        )}
        {/* PageLayout sets the page's width; a page that fills the height grows in this column.
            Relative, so nothing absolute in a page (a screen-reader-only status) escapes the
            scrolling area and makes the window scroll past the frame. */}
        <main
          className={cn(
            "relative flex min-w-0 flex-1 flex-col pr-safe pl-safe md:overflow-y-auto md:pb-0",
            fullScreenOnPhone ? "min-h-0 pb-safe" : !ownFooterOnPhone && "pb-safe-bottom-bar",
          )}
        >
          {/* A page that fills the height scrolls its own panes, so this column keeps to main's height. */}
          <div className="flex flex-1 flex-col p-4 pb-0 has-[[data-fill]]:min-h-0 md:p-page">
            {/* Each page's header shows the banner under itself, so the page's title never moves.
                Sign-in methods and each Settings page say so themselves, in place of the banner. */}
            <PageNoticeProvider
              notice={
                member.secondFactorEnrolmentRequired &&
                pathname !== signInMethodsPath &&
                !pathname.startsWith(settingsPathPrefix) ? (
                  <SecondFactorBanner recoveryCodesRequired={member.recoveryCodesRequired} />
                ) : null
              }
            >
              {children}
            </PageNoticeProvider>
          </div>
        </main>
      </div>
      {!wide && !fullScreenOnPhone && !ownFooterOnPhone && (
        <BottomBar navigation={navigation} unreadCounts={unreadCounts} />
      )}
    </>
  );
}
