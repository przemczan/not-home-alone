import { createContext, use } from "react";
import type * as React from "react";

const PageNoticeContext = createContext<React.ReactNode>(null);

export interface PageNoticeProviderProps {
  /** The notice every PageHeader within shows under itself, usually an Alert; none when null. */
  notice: React.ReactNode;
  children?: React.ReactNode;
}

/**
 * Gives every page within a notice about the whole app, such as an Alert that the member must add a
 * second step: each PageHeader shows it right under itself (after the tab bar and intro when it has
 * tabs), so the page's title stays where it always is and no page passes the notice by hand. Put it
 * around the app's pages, once.
 *
 * @example
 * <PageNoticeProvider notice={needsSecondStep ? <Alert tone="warning" title="Add a second step">…</Alert> : null}>
 *   <Outlet />
 * </PageNoticeProvider>
 */
export function PageNoticeProvider({ notice, children }: PageNoticeProviderProps) {
  return <PageNoticeContext value={notice}>{children}</PageNoticeContext>;
}

/** The notice the nearest PageNoticeProvider gives, or null outside one. */
export function usePageNotice(): React.ReactNode {
  return use(PageNoticeContext);
}
