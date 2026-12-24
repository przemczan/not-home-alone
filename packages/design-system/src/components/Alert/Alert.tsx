import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { Icon, type IconName } from "../Icon/index.ts";

const alertVariants = cva("flex items-start gap-2.5 rounded-lg border border-solid px-3 py-2.5", {
  variants: {
    tone: {
      neutral: "border-border bg-popover",
      info: "border-info-border bg-info-subtle",
      success: "border-success-border bg-success-subtle",
      warning: "border-warning-border bg-warning-subtle",
      danger: "border-destructive-border bg-destructive-subtle",
    },
  },
  defaultVariants: { tone: "info" },
});

const toneIcon: Record<AlertTone, { readonly name: IconName; readonly className: string }> = {
  neutral: { name: "info", className: "text-muted-foreground" },
  info: { name: "info", className: "text-info-foreground" },
  success: { name: "circle-check", className: "text-success-foreground" },
  warning: { name: "triangle-alert", className: "text-warning-foreground" },
  danger: { name: "circle-alert", className: "text-destructive-text" },
};

export type AlertTone = "neutral" | "info" | "success" | "warning" | "danger";

export interface AlertProps {
  /**
   * `info`, `success`, `warning`, `danger` (errors), `neutral`. A `danger` alert is announced at
   * once (`role="alert"`); the others politely (`role="status"`).
   * @defaultValue "info"
   */
  tone?: AlertTone;
  /**
   * Whether it is announced when it appears or changes. False for a lasting fact among a page's
   * content, such as a row's state, which would otherwise be read out at every update.
   * @defaultValue true
   */
  live?: boolean;
  /** A short first line in semibold. */
  title?: React.ReactNode;
  /** The message: what happened and what to do. */
  children?: React.ReactNode;
  /** An inline Button or link on the right, or under the text where it is narrow, such as "Try again". */
  action?: React.ReactNode;
  /** Shows a dismiss button that calls it. */
  onClose?: () => void;
  /**
   * The dismiss button's name in the screen's language.
   * @defaultValue "Dismiss"
   */
  closeLabel?: string;
  className?: string;
}

/**
 * An inline message about the page or a form: sign-in errors, a "Test connection" result, a
 * warning before a risky setting. Not for transient confirmations (use a Toast).
 *
 * @example
 * <Alert tone="danger" title="Sign-in failed">The email or password is wrong.</Alert>
 */
export function Alert({
  tone = "info",
  live = true,
  title,
  children,
  action,
  onClose,
  closeLabel = "Dismiss",
  className,
}: AlertProps) {
  const icon = toneIcon[tone];
  return (
    <div
      role={live ? (tone === "danger" ? "alert" : "status") : undefined}
      className={cn(alertVariants({ tone }), className)}
    >
      <span className={cn("mt-0.5 grid", icon.className)}>
        <Icon name={icon.name} size={16} />
      </span>
      {/* The action wraps under the text once the text would get narrower than 16rem, as on a phone. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-2.5 gap-y-2">
        <div className="min-w-0 grow basis-64">
          {/* type-body-sm sets the 13px size; the weight goes on the text, as the font shorthand would override it. */}
          {title != null && (
            <p className="m-0 type-body-sm font-semibold text-foreground">{title}</p>
          )}
          {children != null && <div className="type-body-sm text-muted-foreground">{children}</div>}
        </div>
        {action != null && <div className="max-w-full flex-none">{action}</div>}
      </div>
      {onClose && (
        <button
          type="button"
          aria-label={closeLabel}
          title={closeLabel}
          onClick={onClose}
          className={cn(
            "relative hit-area grid flex-none rounded-xs border-0 bg-transparent p-0.5 text-subtle-foreground transition-colors duration-fast ease-out hover:bg-accent hover:text-foreground",
            interactive,
          )}
        >
          <Icon name="x" size={14} />
        </button>
      )}
    </div>
  );
}
