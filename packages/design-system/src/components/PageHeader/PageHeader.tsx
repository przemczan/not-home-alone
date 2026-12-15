import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { usePageNotice } from "./PageNotice.tsx";

export interface PageHeaderProps {
  /** The page's title, its one `h1`: one line, truncated when it doesn't fit. */
  title: React.ReactNode;
  /**
   * A sentence about the page: under the title without tabs; with tabs, under the tab bar as the
   * section's intro, so its length never moves the tabs.
   */
  description?: React.ReactNode;
  /** Right-aligned buttons on the title row: at most one primary. */
  actions?: React.ReactNode;
  /** Inline after the title: a status Badge, an ID. */
  meta?: React.ReactNode;
  /**
   * A way back, usually a 44px icon-only link named by where it leads, at the start of the title
   * row (before the `leading` picture when there is one), so the title stays on the same line as on
   * a page without one.
   */
  back?: React.ReactNode;
  /**
   * Under the title row and above the tab bar: who or what the page is about, such as a member's
   * @username and badges. The same on every tab, so the tabs stay put as they change.
   */
  details?: React.ReactNode;
  /** Beside the title row and the details: a picture of who the page is about, such as an Avatar. */
  leading?: React.ReactNode;
  /** The tabs, usually Tabs: shown in the 48px tab bar under the title row. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * The top of a page, in the same place on every page (spec.md › Page layout): a one-line title row
 * with the page's actions, then a fixed 48px tab bar that scrolls sideways when the tabs are given
 * as `children`. On phones the title row scrolls away and the tab bar sticks under the app bar;
 * from 768px the title row and tab bar stick together at the top of the content. Put it first in a
 * PageLayout, whose box is what they stick within. The notice of a PageNoticeProvider around it
 * shows right after it (after the intro with tabs), outside the sticky part.
 *
 * @example
 * <PageHeader title="Settings" description="Who the family is and how it signs in.">
 *   <Tabs aria-label="Settings sections" tabs={sections} value={current} />
 * </PageHeader>
 */
export function PageHeader({
  title,
  description,
  actions,
  meta,
  back,
  details,
  leading,
  children,
  className,
}: PageHeaderProps) {
  const tabbed = children != null;
  const notice = usePageNotice();
  const intro =
    description != null ? (
      <p className="m-0 max-w-180 type-body text-muted-foreground">{description}</p>
    ) : null;

  const heading = (
    <>
      {/* Actions too wide to leave the title 160px drop under it, rather than truncate it away; the
          title keeps its 44px line then, so the h1 stays where it is on every page. */}
      <div className="flex min-h-row flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-h-row min-w-0 grow basis-40 items-center gap-2.5">
          {back != null && leading == null && <div className="flex flex-none">{back}</div>}
          <h1 className="m-0 min-w-0 truncate type-page-title text-foreground">{title}</h1>
          {meta != null && <div className="flex flex-none items-center gap-2">{meta}</div>}
        </div>
        {actions != null && <div className="flex flex-none items-center gap-2">{actions}</div>}
      </div>
      {details != null && <div className="min-w-0">{details}</div>}
    </>
  );

  return (
    <>
      <div
        data-slot="page-header"
        className={cn(
          // With tabs, on phones a box of no size, so the tab bar sticks within the whole page
          // rather than this header. From 768px the header sticks at the top of the content, its
          // background hiding what scrolls under it; -mt-4 and pt-4 keep its place at rest.
          tabbed ? "contents" : "flex flex-col gap-1",
          "md:sticky md:top-0 md:z-sticky md:-mt-4 md:flex md:flex-col md:bg-background md:pt-4",
          className,
        )}
      >
        {leading != null ? (
          <div className="flex min-w-0 items-center gap-4">
            {back != null && <div className="flex flex-none">{back}</div>}
            <div className="flex flex-none">{leading}</div>
            <div className="flex min-w-0 flex-1 flex-col">{heading}</div>
          </div>
        ) : (
          heading
        )}
        {!tabbed && intro}
        {tabbed && (
          <div
            data-slot="page-header-tabs"
            className="sticky top-safe-app-bar z-sticky -mx-4 flex h-12 flex-none items-end overflow-hidden bg-background px-4 *:min-w-0 *:flex-1 md:static md:mx-0 md:px-0"
          >
            {children}
          </div>
        )}
      </div>
      {tabbed && intro}
      {notice}
    </>
  );
}
