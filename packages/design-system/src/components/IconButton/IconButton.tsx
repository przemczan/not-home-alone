import { cva } from "class-variance-authority";
import { motion } from "motion/react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { clickable, disabledState } from "../../lib/interactive.ts";
import { usePressMotion, type MotionConflictingProps } from "../../lib/motion.ts";

const iconButtonVariants = cva(
  [
    "inline-grid flex-none place-items-center rounded-md border border-solid p-0",
    clickable,
    disabledState,
    "transition-colors duration-fast ease-out",
  ],
  {
    variants: {
      variant: {
        ghost:
          "border-transparent bg-transparent text-muted-foreground enabled:hover:bg-accent enabled:hover:text-foreground enabled:active:bg-accent-pressed",
        secondary:
          "border-border-strong bg-card text-foreground enabled:hover:bg-accent enabled:active:bg-accent-pressed",
        primary:
          "border-transparent bg-primary text-primary-foreground enabled:hover:bg-primary-hover enabled:active:bg-primary-pressed",
      },
      size: {
        md: "size-control-md",
        lg: "size-control-lg",
      },
    },
    defaultVariants: { variant: "ghost", size: "md" },
  },
);

export interface IconButtonProps extends Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  MotionConflictingProps
> {
  /** The icon, usually `<Icon name="…" />`; it is decorative, `label` names the button. */
  icon: React.ReactNode;
  /** Required accessible label (`aria-label`); also shown as the native `title`. */
  label: string;
  /** @defaultValue "ghost" */
  variant?: "ghost" | "secondary" | "primary";
  /**
   * Square size: `md` 44px, `lg` 48px; both are at least the 44px touch target.
   * @defaultValue "md"
   */
  size?: "md" | "lg";
  /** @defaultValue false */
  disabled?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

/**
 * A square, icon-only button for toolbars, row actions and headers. Always give it a `label`.
 *
 * @example
 * <IconButton label="More" icon={<Icon name="more-horizontal" />} />
 */
export function IconButton({
  icon,
  label,
  variant = "ghost",
  size = "md",
  disabled = false,
  type = "button",
  className,
  ...rest
}: IconButtonProps) {
  const pressMotion = usePressMotion();
  return (
    <motion.button
      {...(!disabled && pressMotion)}
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={cn(iconButtonVariants({ variant, size }), className)}
      {...rest}
    >
      {icon}
    </motion.button>
  );
}

const iconButtonLinkVariants = cva(
  [
    "inline-grid flex-none place-items-center rounded-md border border-solid p-0 no-underline",
    clickable,
    "transition-colors duration-fast ease-out",
  ],
  {
    variants: {
      variant: {
        ghost:
          "border-transparent bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground active:bg-accent-pressed",
        secondary:
          "border-border-strong bg-card text-foreground hover:bg-accent active:bg-accent-pressed",
      },
      size: {
        md: "size-control-md",
        lg: "size-control-lg",
      },
    },
    defaultVariants: { variant: "ghost", size: "md" },
  },
);

export interface IconButtonLinkProps extends Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "href" | MotionConflictingProps
> {
  /** Where the link goes: a page, or a file the browser downloads (with `download`). */
  href: string;
  /** The icon, usually `<Icon name="…" />`; it is decorative, `label` names the link. */
  icon: React.ReactNode;
  /** Required accessible label (`aria-label`); also shown as the native `title`. */
  label: string;
  /** @defaultValue "ghost" */
  variant?: "ghost" | "secondary";
  /**
   * Square size: `md` 44px, `lg` 48px; both are at least the 44px touch target.
   * @defaultValue "md"
   */
  size?: "md" | "lg";
  ref?: React.Ref<HTMLAnchorElement>;
}

/**
 * A plain link that looks like an IconButton, for a row action that is a navigation: a download the
 * browser handles itself (and can resume). Always give it a `label`.
 *
 * @example
 * <IconButtonLink href="/api/v1/home/content?path=report.pdf" download label="Download report.pdf" icon={<Icon name="download" />} />
 */
export function IconButtonLink({
  icon,
  label,
  variant = "ghost",
  size = "md",
  className,
  ...rest
}: IconButtonLinkProps) {
  return (
    <motion.a
      {...usePressMotion()}
      aria-label={label}
      title={label}
      className={cn(iconButtonLinkVariants({ variant, size }), className)}
      {...rest}
    >
      {icon}
    </motion.a>
  );
}
