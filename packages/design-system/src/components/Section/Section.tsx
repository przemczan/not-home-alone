import { useId } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";

export interface SectionProps {
  /** The group's heading, an `h2`; it names the section. */
  title: React.ReactNode;
  /** A sentence under the title. */
  description?: React.ReactNode;
  /** Controls on the right of the title, such as an "Add" button. */
  actions?: React.ReactNode;
  /** The group's content: usually a Card, a list or a form. */
  children?: React.ReactNode;
  className?: string;
}

/**
 * A titled group of a page's content, for content that reads as one part but needs no box around
 * it: an `h2` with an optional description and actions, then the content. A page's groups sit
 * 16px apart in its PageLayout; a Section that follows another sits 32px from it, so titled
 * groups read as separate.
 *
 * @example
 * <Section title="Devices" description="Where you are signed in." actions={<Button variant="secondary">Sign out others</Button>}>
 *   <Card padding="none">…</Card>
 * </Section>
 */
export function Section({ title, description, actions, children, className }: SectionProps) {
  const titleId = useId();
  return (
    <section
      data-slot="section"
      aria-labelledby={titleId}
      className={cn("flex min-w-0 flex-col gap-3 [[data-slot=section]+&]:mt-4", className)}
    >
      {/* A lone title sits on the actions' centre line; with a description, the two lines start
          at the actions' top. */}
      <div className={cn("flex gap-3", description == null ? "items-center" : "items-start")}>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="m-0 type-section-title text-foreground">
            {title}
          </h2>
          {description != null && (
            <p className="m-0 mt-0.5 type-body-sm text-subtle-foreground">{description}</p>
          )}
        </div>
        {actions != null && <div className="flex flex-none items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
