import type * as React from "react";
import { cn } from "../../lib/cn.ts";

const widthClasses = {
  narrow: "max-w-content-narrow",
  wide: "max-w-content",
} as const;

// Grows to the height left, for a split view that scrolls its own panes. Under 1024px it undoes the
// app's page padding (16px on phones, page-padding from 768px) to run edge to edge; there, no
// w-full: the column stretches it, margins included, where 100% would keep it the padded width and
// leave a strip on the right. From 1024px it keeps the padding and the page's width, as any page.
const fillClasses = "-mx-4 -mt-4 min-h-0 flex-1 md:-m-page lg:mx-auto lg:my-0 lg:w-full lg:gap-4";
const fillWidthClasses = {
  narrow: "lg:max-w-content-narrow",
  wide: "lg:max-w-content",
} as const;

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
   * The height left, for a split view such as Chat whose panes scroll on their own. Under 1024px
   * it runs edge to edge, without the page padding and the gap between groups; from 1024px it keeps
   * them and `width`, like any page, and the split view frames itself as a Card does.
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
        fill
          ? [fillClasses, fillWidthClasses[width]]
          : ["mx-auto w-full gap-4", widthClasses[width]],
        className,
      )}
    >
      {header}
      {children}
    </div>
  );
}
