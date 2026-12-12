import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  type RouterHistory,
} from "@tanstack/react-router";
import { NotFound } from "./shell/not-found.tsx";
import { RootLayout } from "./shell/root-layout.tsx";
import { HomePage } from "./surfaces/home/home-page.tsx";
import { MembersPage } from "./surfaces/members/members-page.tsx";
import { SetupPage } from "./surfaces/setup/setup-page.tsx";
import { SignInPage, validateSignInSearch } from "./surfaces/sign-in/sign-in-page.tsx";

const rootRoute = createRootRoute({ component: RootLayout, notFoundComponent: NotFound });
const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: HomePage });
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
const membersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/members",
  component: MembersPage,
});

const routeTree = rootRoute.addChildren([homeRoute, signInRoute, setupRoute, membersRoute]);

/** The app's router; tests give it a memory history. */
export function createAppRouter(history: RouterHistory = createBrowserHistory()) {
  return createRouter({ routeTree, history });
}

export const router = createAppRouter();

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
