import { Card } from "@nothomealone/design-system";
import { useId, type ReactNode } from "react";

interface SettingsGroupProps {
  readonly title: string;
  /** A line under the title: what the group's settings do. */
  readonly description?: string | undefined;
  /** Whether the Card has no padding, for a list edge to edge. */
  readonly flush?: boolean;
  readonly children: ReactNode;
}

/**
 * One group of a Settings page: a heading that names the region, a line on what it does, and a
 * Card with its settings. A page with several groups lists them one under another.
 */
export function SettingsGroup({ title, description, flush = false, children }: SettingsGroupProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={headingId} className="m-0 type-section-title text-foreground">
          {title}
        </h2>
        {description === undefined ? null : (
          <p className="m-0 type-body-sm text-muted-foreground">{description}</p>
        )}
      </div>
      <Card padding={flush ? "none" : "md"}>{children}</Card>
    </section>
  );
}
