import { cva } from "class-variance-authority";
import { motion } from "motion/react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { clickable } from "../../lib/interactive.ts";
import { usePressMotion, type MotionConflictingProps } from "../../lib/motion.ts";
import { Icon } from "../Icon/index.ts";

const buttonVariants = cva(
  [
    "inline-flex flex-none items-center justify-center whitespace-nowrap rounded-md border border-solid font-sans",
    clickable,
    "transition-colors duration-fast ease-out",
    // A loading button is disabled but keeps its full colour behind the spinner.
    "disabled:cursor-not-allowed disabled:not-aria-busy:opacity-50",
  ],
  {
    variants: {
      variant: {
        primary:
          "border-transparent bg-primary text-primary-foreground enabled:hover:bg-primary-hover enabled:active:bg-primary-pressed",
        accent:
          "border-transparent bg-brand text-brand-foreground enabled:hover:bg-brand-hover enabled:active:bg-brand-pressed",
        secondary:
          "border-border-strong bg-card text-foreground shadow-xs enabled:hover:bg-accent enabled:active:bg-accent-pressed",
        ghost:
          "border-transparent bg-transparent text-foreground enabled:hover:bg-accent enabled:active:bg-accent-pressed",
        danger:
          "border-transparent bg-destructive text-destructive-foreground enabled:hover:bg-destructive-hover enabled:active:bg-destructive-pressed",
        "danger-ghost":
          "border-transparent bg-transparent text-destructive-text enabled:hover:bg-destructive-subtle enabled:active:bg-destructive-subtle",
      },
      size: {
        md: "h-control-md gap-1.5 px-3 type-label",
        lg: "h-control-lg gap-2 px-4 type-body",
      },
      fullWidth: {
        true: "flex w-full",
        false: "",
      },
    },
    defaultVariants: { variant: "primary", size: "md", fullWidth: false },
  },
);

export interface ButtonProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  MotionConflictingProps
> {
  /**
   * `primary` = ink fill, the one main action of a view; `accent` = ember fill, only for brand
   * moments such as sign-in; `secondary` = bordered surface, for everything else in toolbars;
   * `ghost`; `danger` = destructive fill; `danger-ghost`.
   * @defaultValue "primary"
   */
  variant?: "primary" | "accent" | "secondary" | "ghost" | "danger" | "danger-ghost";
  /**
   * Height: `md` 44px, `lg` 48px; both are at least the 44px touch target.
   * @defaultValue "md"
   */
  size?: "md" | "lg";
  /** Shown before the label, usually `<Icon size={14} />`. Replaced by the spinner while `loading`. */
  iconLeft?: React.ReactNode;
  /** Shown after the label. */
  iconRight?: React.ReactNode;
  /**
   * Shows a spinner, sets `aria-busy` and disables the button until the work is done.
   * @defaultValue false
   */
  loading?: boolean;
  /** @defaultValue false */
  disabled?: boolean;
  /**
   * Stretches the button to the width of its container.
   * @defaultValue false
   */
  fullWidth?: boolean;
  children?: React.ReactNode;
  ref?: React.Ref<HTMLButtonElement>;
}

/**
 * The action control. One `primary` per view; `accent` only for brand moments like sign-in. It
 * scales to `pressScale` while pressed, on Motion's `snappy` spring (not under reduced motion).
 *
 * @example
 * <Button iconLeft={<Icon name="plus" size={14} />}>New user</Button>
 * <Button variant="secondary">Export</Button>
 */
export function Button({
  variant = "primary",
  size = "md",
  iconLeft,
  iconRight,
  loading = false,
  disabled = false,
  fullWidth = false,
  type = "button",
  className,
  children,
  ...rest
}: ButtonProps) {
  const pressMotion = usePressMotion();
  return (
    <motion.button
      {...(!disabled && !loading && pressMotion)}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size, fullWidth }), className)}
      {...rest}
    >
      {loading ? (
        <Icon name="loader-circle" size={size === "lg" ? 16 : 14} className="animate-spin" />
      ) : (
        iconLeft
      )}
      {/* lg is 14px medium: type-body sets the size, the weight goes on the label (a type-* font shorthand would override it). */}
      {children != null && (
        <span className={size === "lg" ? "font-medium" : undefined}>{children}</span>
      )}
      {iconRight}
    </motion.button>
  );
}

const buttonLinkVariants = cva(
  [
    "inline-flex flex-none items-center justify-center whitespace-nowrap rounded-md border border-solid font-sans no-underline",
    clickable,
    "transition-colors duration-fast ease-out",
  ],
  {
    variants: {
      variant: {
        primary:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-pressed",
        secondary:
          "border-border-strong bg-card text-foreground shadow-xs hover:bg-accent active:bg-accent-pressed",
      },
      size: {
        md: "h-control-md gap-1.5 px-3 type-label",
        lg: "h-control-lg gap-2 px-4 type-body",
      },
      fullWidth: {
        true: "flex w-full",
        false: "",
      },
    },
    defaultVariants: { variant: "primary", size: "md", fullWidth: false },
  },
);

export interface ButtonLinkProps extends Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "href" | MotionConflictingProps
> {
  /** Where the link goes: a page, or a file the browser downloads (with `download`). */
  href: string;
  /**
   * `primary` = ink fill, the one main action of a view; `secondary` = bordered surface.
   * @defaultValue "primary"
   */
  variant?: "primary" | "secondary";
  /**
   * Height: `md` 44px, `lg` 48px; both are at least the 44px touch target.
   * @defaultValue "md"
   */
  size?: "md" | "lg";
  /** Shown before the label, usually `<Icon size={14} />`. */
  iconLeft?: React.ReactNode;
  /** Shown after the label, such as an arrow to the page it leads to. */
  iconRight?: React.ReactNode;
  /**
   * Stretches the link to the width of its container.
   * @defaultValue false
   */
  fullWidth?: boolean;
  children?: React.ReactNode;
  ref?: React.Ref<HTMLAnchorElement>;
}

/**
 * A plain link that looks like a Button, for an action that is a navigation: a download the
 * browser handles itself (and can resume), or a page to go to.
 *
 * @example
 * <ButtonLink href="/api/v1/public/share-links/…/content" download iconLeft={<Icon name="download" size={14} />}>Download</ButtonLink>
 */
export function ButtonLink({
  variant = "primary",
  size = "md",
  iconLeft,
  iconRight,
  fullWidth = false,
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <motion.a
      {...usePressMotion()}
      className={cn(buttonLinkVariants({ variant, size, fullWidth }), className)}
      {...rest}
    >
      {iconLeft}
      {children != null && (
        <span className={size === "lg" ? "font-medium" : undefined}>{children}</span>
      )}
      {iconRight}
    </motion.a>
  );
}
