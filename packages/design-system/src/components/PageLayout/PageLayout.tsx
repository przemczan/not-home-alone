import type * as React from "react";
import { cn } from "../../lib/cn.ts";

const widthClasses = {
  narrow: "max-w-content-narrow",
  wide: "max-w-content",
} as const;

// Undoes the app's page padding (16px on phones, page-padding from 768px) and grows to the height
// left, for a split view that scrolls its own panes. No w-full: the column stretches it, margins
// included, where 100% would keep it the padded width and leave a strip on the right.
const fillClasses = "-mx-4 -mt-4 min-h-0 flex-1 md:-m-page";

export interface PageLayoutProps {
  /** The page's PageHeader; it may come first in `children` instead. */
  header?: React.ReactNode;
  /** The content: Cards and Sections, 16px apart. */
  children?: React.ReactNode;
  /**
   * `wide` (up to `content-max`) for every page; `narrow` (720px) only for a short message page,
   * such as an error or "not allowed".
   * @defaultValue "wide"
   */
  width?: "narrow" | "wide";
  /**
   * The whole width and height left, without the page padding, for a split view such as Chat;
   * `width` and the gap between groups don't apply.
   * @defaultValue false
   */
  fill?: boolean;
  className?: string;
}

/**
 * The one layout of a page (spec.md › Page layout): the PageHeader, then the content grouped in
 * Cards or Sections 16px apart, centred at the page's width. It sits in the app's page padding,
 * and its box is what the PageHeader's title row and tab bar stick within.
 *
 * @example
 * <PageLayout header={<PageHeader title="Profile" />}>
 *   <Card title="Your details">…</Card>
 * </PageLayout>
 */
export function PageLayout({
  header,
  children,
  width = "wide",
  fill = false,
  className,
}: PageLayoutProps) {
  return (
    <div
      data-slot="page-layout"
      // The app's frame keeps a filling page to the height left (apps/web root-layout.tsx).
      data-fill={fill ? "" : undefined}
      className={cn(
        "flex min-w-0 flex-col",
        fill ? fillClasses : ["mx-auto w-full gap-4", widthClasses[width]],
        className,
      )}
    >
      {header}
      {children}
    </div>
  );
}
