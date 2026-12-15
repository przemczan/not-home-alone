import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";

const badgeVariants = cva(
  "inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full border border-solid type-caption",
  {
    variants: {
      tone: {
        neutral: "border-neutral-border bg-neutral-subtle text-neutral-foreground",
        accent: "border-brand-subtle bg-brand-subtle text-brand-subtle-foreground",
        success: "border-success-border bg-success-subtle text-success-foreground",
        warning: "border-warning-border bg-warning-subtle text-warning-foreground",
        danger: "border-destructive-border bg-destructive-subtle text-destructive-text",
        info: "border-info-border bg-info-subtle text-info-foreground",
      },
      size: {
        sm: "h-5.5 px-1.5",
        md: "h-6.5 px-2",
      },
    },
    defaultVariants: { tone: "neutral", size: "md" },
  },
);

const dotTone = {
  neutral: "bg-subtle-foreground",
  accent: "bg-indicator",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-destructive",
  info: "bg-info",
} as const;

export interface BadgeProps {
  /**
   * Status colour: `neutral` inactive or draft, `success` active, `warning` pending, `danger`
   * failed or blocked, `info` informational, `accent` brand or new. Never rely on colour alone:
   * always include a word.
   * @defaultValue "neutral"
   */
  tone?: "neutral" | "accent" | "success" | "warning" | "danger" | "info";
  /**
   * A leading status dot; use it in tables for a record's status.
   * @defaultValue false
   */
  dot?: boolean;
  /** A leading Icon, 14px, such as an hourglass on "Waiting"; the words still say it all. */
  icon?: React.ReactNode;
  /**
   * Geist Mono, for IDs, versions and codes.
   * @defaultValue false
   */
  mono?: boolean;
  /**
   * Height: `sm` 22px, `md` 26px, so the 14px text (19.6px line) fits inside the border.
   * @defaultValue "md"
   */
  size?: "sm" | "md";
  children?: React.ReactNode;
  className?: string;
}

/**
 * A compact status or label chip: the main way to show a record's status in tables and headers.
 *
 * @example
 * <Badge tone="success" dot>Active</Badge>
 * <Badge mono>v2.4.1</Badge>
 * <Badge tone="info" icon={<Icon name="hourglass" size={14} />}>Waiting</Badge>
 */
export function Badge({
  tone = "neutral",
  dot = false,
  icon,
  mono = false,
  size = "md",
  children,
  className,
}: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone, size }), className)}>
      {dot && (
        <span aria-hidden="true" className={cn("size-1.5 flex-none rounded-full", dotTone[tone])} />
      )}
      {icon}
      {/* type-caption sets the size; weight and family go on the text, as the font shorthand would override them. */}
      <span className={cn("font-medium", mono && "font-mono")}>{children}</span>
    </span>
  );
}
