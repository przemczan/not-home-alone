import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { LiveUpdatesClientFactory } from "./api/live-updates-client.ts";
import { ModuleGate } from "./shell/module-gate.tsx";
import { NotFound } from "./shell/not-found.tsx";
import { RootLayout } from "./shell/root-layout.tsx";
import { exactSearch } from "./shell/search-text.ts";
import type { WebSurface } from "./shell/surfaces.ts";
import { surfaces as registeredSurfaces } from "./surfaces.ts";
import {
  AppSignInPage,
  validateAppSignInSearch,
} from "./surfaces/app-sign-in/app-sign-in-page.tsx";
import {
  ConnectAssistantPage,
  validateConnectAssistantSearch,
} from "./surfaces/connect-assistant/connect-assistant-page.tsx";
import { AccountLayout } from "./surfaces/account/account-layout.tsx";
import { AssistantsPage } from "./surfaces/account/assistants/assistants-page.tsx";
import { NewPasswordPage } from "./surfaces/account/new-password-page.tsx";
import { NotificationSettingsPage } from "./surfaces/account/notifications-page.tsx";
import { ProfilePage } from "./surfaces/account/profile-page.tsx";
import { SessionsPage } from "./surfaces/account/sessions-page.tsx";
import { SignInHistoryPage } from "./surfaces/account/sign-in-history-page.tsx";
import { SignInMethodsPage } from "./surfaces/account/sign-in-methods/sign-in-methods-page.tsx";
import { ConfirmEmailPage } from "./surfaces/confirm-email/confirm-email-page.tsx";
import { HomePage } from "./surfaces/home/home-page.tsx";
import { JoinPage, validateJoinSearch } from "./surfaces/join/join-page.tsx";
import { MemberPage } from "./surfaces/members/member-page.tsx";
import { MembersPage } from "./surfaces/members/members-page.tsx";
import { validateTabSearch } from "./surfaces/members/paths.ts";
import { NotificationsPage } from "./surfaces/notifications/notifications-page.tsx";
import { AuditLogSettingsPage } from "./surfaces/settings/audit-log-settings-page.tsx";
import { BackupsSettingsPage } from "./surfaces/settings/backups-settings-page.tsx";
import { EmailSettingsPage } from "./surfaces/settings/email-settings-page.tsx";
import { FamilySettingsPage } from "./surfaces/settings/family-settings-page.tsx";
import { FilesSettingsPage } from "./surfaces/settings/files-settings-page.tsx";
import { IntegrationsSettingsPage } from "./surfaces/settings/integrations/integrations-settings-page.tsx";
import { WebhookPage } from "./surfaces/settings/integrations/webhook-page.tsx";
import { ModulesSettingsPage } from "./surfaces/settings/modules-settings-page.tsx";
import { SettingsLayout } from "./surfaces/settings/settings-layout.tsx";
import { SignInSettingsPage } from "./surfaces/settings/sign-in-settings-page.tsx";
import { validateSignInSettingsSearch } from "./surfaces/settings/sign-in-settings-search.ts";
import { UpdatesSettingsPage } from "./surfaces/settings/updates-settings-page.tsx";
import { SetupPage } from "./surfaces/setup/setup-page.tsx";
import { SignInPage, validateSignInSearch } from "./surfaces/sign-in/sign-in-page.tsx";

function createRouteTree(
  surfaces: readonly WebSurface[],
  createLiveUpdatesClient: LiveUpdatesClientFactory | undefined,
) {
  const rootRoute = createRootRoute({
    component: () => (
      <RootLayout surfaces={surfaces} createLiveUpdatesClient={createLiveUpdatesClient} />
    ),
    notFoundComponent: NotFound,
  });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => <HomePage surfaces={surfaces} />,
  });
  const signInRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/sign-in",
    validateSearch: validateSignInSearch,
    component: SignInPage,
  });
  const setupRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/setup",
    component: SetupPage,
  });
  const joinRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/join",
    validateSearch: validateJoinSearch,
    component: JoinPage,
  });
  const confirmEmailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/confirm-email",
    component: ConfirmEmailPage,
  });
  const membersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/members",
    validateSearch: validateTabSearch,
    component: MembersRoute,
  });
  function MembersRoute(): ReactNode {
    return <MembersPage tab={membersRoute.useSearch().tab} />;
  }
  const memberRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/members/$memberId",
    validateSearch: validateTabSearch,
    component: MemberRoute,
  });
  // Its return type is given, so the route's type doesn't depend on the component reading it.
  function MemberRoute(): ReactNode {
    const { memberId } = memberRoute.useParams();
    const { tab } = memberRoute.useSearch();
    // Keyed by the member, so one member's link or error never shows on another's page.
    return <MemberPage key={memberId} memberId={memberId} tab={tab} surfaces={surfaces} />;
  }
  const notificationsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/notifications",
    component: NotificationsPage,
  });
  // Mounted once around every Settings tab, so the tab bar keeps its focus and place between them.
  const settingsLayoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: "settings-layout",
    component: SettingsLayout,
  });
  const modulesSettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/modules",
    component: ModulesSettingsPage,
  });
  const familySettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/family",
    component: FamilySettingsPage,
  });
  const filesSettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/files",
    component: () => <FilesSettingsPage surfaces={surfaces} />,
  });
  const emailSettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/email",
    component: EmailSettingsPage,
  });
  const backupsSettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/backups",
    component: BackupsSettingsPage,
  });
  const updatesSettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/updates",
    component: UpdatesSettingsPage,
  });
  const signInSettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/sign-in",
    validateSearch: validateSignInSettingsSearch,
    component: SignInSettingsRoute,
  });
  function SignInSettingsRoute(): ReactNode {
    return <SignInSettingsPage adding={signInSettingsRoute.useSearch().add} />;
  }
  const integrationsSettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/integrations",
    component: () => <IntegrationsSettingsPage surfaces={surfaces} />,
  });
  // A page of its own, not a tab: it brings its own header, with the way back to Integrations.
  const webhookRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings/integrations/webhooks/$webhookId",
    component: WebhookRoute,
  });
  function WebhookRoute(): ReactNode {
    const { webhookId } = webhookRoute.useParams();
    // Keyed by the webhook, so one's failed test never shows on another's page.
    return <WebhookPage key={webhookId} webhookId={webhookId} />;
  }
  const auditLogSettingsRoute = createRoute({
    getParentRoute: () => settingsLayoutRoute,
    path: "/settings/audit-log",
    component: () => <AuditLogSettingsPage surfaces={surfaces} />,
  });
  // Mounted once around every Account tab, so the tab bar keeps its focus and place between them.
  const accountLayoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    id: "account-layout",
    component: AccountLayout,
  });
  const profileRoute = createRoute({
    getParentRoute: () => accountLayoutRoute,
    path: "/account/profile",
    component: ProfilePage,
  });
  const signInHistoryRoute = createRoute({
    getParentRoute: () => accountLayoutRoute,
    path: "/account/sign-ins",
    component: SignInHistoryPage,
  });
  const sessionsRoute = createRoute({
    getParentRoute: () => accountLayoutRoute,
    path: "/account/sessions",
    component: SessionsPage,
  });
  const signInMethodsRoute = createRoute({
    getParentRoute: () => accountLayoutRoute,
    path: "/account/sign-in-methods",
    component: SignInMethodsPage,
  });
  const notificationSettingsRoute = createRoute({
    getParentRoute: () => accountLayoutRoute,
    path: "/account/notifications",
    component: () => <NotificationSettingsPage surfaces={surfaces} />,
  });
  const assistantsRoute = createRoute({
    getParentRoute: () => accountLayoutRoute,
    path: "/account/assistants",
    component: () => <AssistantsPage surfaces={surfaces} />,
  });
  const newPasswordRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/account/new-password",
    component: NewPasswordPage,
  });
  // The native app's sign-in: a signed-in route, so the guard has the member sign in first and
  // comes back here with the app's whole link.
  const appSignInRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/app-sign-in",
    validateSearch: validateAppSignInSearch,
    component: AppSignInPage,
  });
  // Where an assistant sends its member to let it connect, as the server tells it (oauth-routes.ts).
  const connectAssistantRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/connect-assistant",
    validateSearch: validateConnectAssistantSearch,
    component: () => <ConnectAssistantPage surfaces={surfaces} />,
  });
  // Each surface opens at /<key>, behind the gate that shows why its module can't be used.
  const surfaceRoutes = surfaces.map((surface) => {
    const gate = createRoute({
      getParentRoute: () => rootRoute,
      path: surface.key,
      component: () => <ModuleGate surface={surface} />,
    });
    return gate.addChildren([...surface.routes(gate)]);
  });

  const platformRoutes = [
    homeRoute,
    signInRoute,
    setupRoute,
    joinRoute,
    confirmEmailRoute,
    membersRoute,
    memberRoute,
    notificationsRoute,
    settingsLayoutRoute.addChildren([
      modulesSettingsRoute,
      familySettingsRoute,
      filesSettingsRoute,
      emailSettingsRoute,
      backupsSettingsRoute,
      updatesSettingsRoute,
      signInSettingsRoute,
      integrationsSettingsRoute,
      auditLogSettingsRoute,
    ]),
    webhookRoute,
    accountLayoutRoute.addChildren([
      profileRoute,
      signInHistoryRoute,
      sessionsRoute,
      signInMethodsRoute,
      notificationSettingsRoute,
      assistantsRoute,
    ]),
    newPasswordRoute,
    appSignInRoute,
    connectAssistantRoute,
  ] as const;
  // The tree is typed by the platform's routes alone, so links to them stay checked at build time;
  // typed with the surfaces' routes, known only at run time, any path would pass.
  return rootRoute.addChildren(
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-unnecessary-type-assertion -- it narrows the tree's inferred type.
    [...platformRoutes, ...surfaceRoutes] as unknown as typeof platformRoutes,
  );
}

export interface AppRouterOptions {
  /** The modules' web surfaces; tests give their own. */
  readonly surfaces?: readonly WebSurface[];
  /** Tests give a memory history. */
  readonly history?: RouterHistory;
  /** Makes the tab's live-updates client; tests give a fake, so no socket opens. */
  readonly createLiveUpdatesClient?: LiveUpdatesClientFactory;
}

/** The app's router. */
export function createAppRouter({
  surfaces = registeredSurfaces,
  history = createBrowserHistory(),
  createLiveUpdatesClient,
}: AppRouterOptions = {}) {
  return createRouter({
    routeTree: createRouteTree(surfaces, createLiveUpdatesClient),
    history,
    ...exactSearch,
  });
}

export const router = createAppRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
