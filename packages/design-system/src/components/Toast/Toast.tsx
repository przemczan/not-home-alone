import { createContext, use, useId, useMemo } from "react";
import type * as React from "react";
import { toast as sonner, Toaster } from "sonner";
import { breakpointQueries } from "../../lib/breakpoints.ts";
import { cn } from "../../lib/cn.ts";
import { interactive } from "../../lib/interactive.ts";
import { useMediaQuery } from "../../lib/useMediaQuery.ts";
import { Icon, type IconName } from "../Icon/index.ts";

/** How long a toast stays by default, in ms, and with an action, which takes longer to reach. */
const DEFAULT_DURATION = 5000;
const ACTION_DURATION = 8000;

/** At most this many toasts show at once; older ones wait behind them. */
const VISIBLE_TOASTS = 3;

export type ToastTone = "neutral" | "info" | "success" | "warning" | "danger";

const toneIcon: Record<ToastTone, { readonly name: IconName; readonly className: string }> = {
  neutral: { name: "info", className: "text-muted-foreground" },
  info: { name: "info", className: "text-info-foreground" },
  success: { name: "circle-check", className: "text-success-foreground" },
  warning: { name: "triangle-alert", className: "text-warning-foreground" },
  danger: { name: "circle-alert", className: "text-destructive-text" },
};

export interface ToastProps {
  /**
   * The icon's colour: `success`, `danger` and so on; the card itself stays neutral.
   * @defaultValue "neutral"
   */
  tone?: ToastTone;
  /** Past tense, object first: "Session signed out", "Settings saved". */
  title?: React.ReactNode;
  /** A line under the title. */
  description?: React.ReactNode;
  /** A Button under the text, such as "Undo" for a reversible action. */
  action?: React.ReactNode;
  /** Shows a "Dismiss" button that calls it. */
  onClose?: () => void;
  className?: string;
}

interface ToastCardProps extends ToastProps {
  /** An `<output>` (a polite `status`) when it stands alone; a plain `<div>` inside the Toaster's live region. */
  readonly live?: boolean;
}

function ToastCard({
  tone = "neutral",
  title,
  description,
  action,
  onClose,
  className,
  live = false,
}: ToastCardProps) {
  const icon = toneIcon[tone];
  const Root = live ? "output" : "div";
  return (
    <Root
      className={cn(
        "flex w-90 max-w-full items-start gap-2.5 rounded-lg border border-solid border-border bg-popover px-3.5 py-3 shadow-md",
        className,
      )}
    >
      <span className={cn("mt-0.5 grid", icon.className)}>
        <Icon name={icon.name} size={16} />
      </span>
      <div className="min-w-0 flex-1">
        {/* type-body-sm sets the 13px size; the weight goes on the text, as the font shorthand would override it. */}
        {title != null && <p className="m-0 type-body-sm font-semibold text-foreground">{title}</p>}
        {description != null && (
          <p className="m-0 type-body-sm text-muted-foreground">{description}</p>
        )}
        {action != null && <div className="mt-2">{action}</div>}
      </div>
      {onClose && (
        <button
          type="button"
          aria-label="Dismiss"
          title="Dismiss"
          onClick={onClose}
          className={cn(
            "relative hit-area grid flex-none rounded-xs border-0 bg-transparent p-0.5 text-subtle-foreground transition-colors duration-fast ease-out hover:text-foreground",
            interactive,
          )}
        >
          <Icon name="x" size={14} />
        </button>
      )}
    </Root>
  );
}

/**
 * One toast card, an `<output>` (a polite `status`). Screens normally show toasts with `useToast()` under a
 * ToastProvider; render this directly only for previews or a toast of your own placing.
 *
 * @example
 * <Toast tone="success" title="Session signed out" onClose={dismiss} />
 */
export function Toast(props: ToastProps) {
  return <ToastCard {...props} live />;
}

export interface ToastOptions {
  /** @defaultValue "neutral" */
  tone?: ToastTone;
  /** Past tense, object first: "Session signed out". */
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A Button such as "Undo"; dismiss the toast in its handler if it should go. */
  action?: React.ReactNode;
  /**
   * How long it stays, in ms; 0 keeps it until dismissed.
   * @defaultValue 5000, or 8000 with an `action`
   */
  duration?: number;
}

export interface ToastApi {
  /** Shows a toast and returns its id. */
  show: (toast: ToastOptions) => string;
  /** Removes a toast early. */
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Numbers the toasts of every provider, as Sonner keeps one store for the page. */
let lastToastId = 0;

/** Sonner's lifetime of a toast: 0 or less never ends, which Sonner spells Infinity. */
function lifetime({ duration, action }: ToastOptions): number {
  const ms = duration ?? (action == null ? DEFAULT_DURATION : ACTION_DURATION);
  return ms <= 0 ? Number.POSITIVE_INFINITY : ms;
}

export interface ToastProviderProps {
  children?: React.ReactNode;
}

/**
 * Holds the app's toasts and shows them with Sonner, above the page (`z-toast`): bottom right
 * from `md` (768px), bottom centre on phones above the bottom bar (libraries.css). Three at most,
 * newest in front; they pause while hovered and go with a swipe or Dismiss. The toasts sit in
 * one polite live region, the "Notifications" landmark, which exists before any toast arrives,
 * so screen readers announce each new one. Wrap the app in it once; screens call `useToast()`.
 *
 * @example
 * <ToastProvider><App /></ToastProvider>
 * // in a screen
 * const toast = useToast();
 * toast.show({ tone: "success", title: "Session signed out" });
 */
export function ToastProvider({ children }: ToastProviderProps) {
  // Each provider shows only its own toasts, though Sonner's store is shared.
  const toasterId = useId();
  const wide = useMediaQuery(breakpointQueries.md);
  const api = useMemo<ToastApi>(
    () => ({
      show: (options) => {
        lastToastId += 1;
        const id = `toast-${lastToastId}`;
        const { duration: _lifetime, ...card } = options;
        sonner.custom(
          () => (
            <ToastCard
              {...card}
              onClose={() => {
                sonner.dismiss(id);
              }}
              className="w-full"
            />
          ),
          { id, toasterId, duration: lifetime(options) },
        );
        return id;
      },
      dismiss: (id) => {
        sonner.dismiss(id);
      },
    }),
    [toasterId],
  );

  return (
    <ToastContext value={api}>
      {children}
      <Toaster
        id={toasterId}
        position={wide ? "bottom-right" : "bottom-center"}
        visibleToasts={VISIBLE_TOASTS}
        expand
        gap={8}
        customAriaLabel="Notifications"
        toastOptions={{ unstyled: true, className: "w-full" }}
      />
    </ToastContext>
  );
}

/** Shows toasts from a screen; it needs a ToastProvider above it. */
export function useToast(): ToastApi {
  const api = use(ToastContext);
  if (api === null) throw new Error("useToast() needs a <ToastProvider> above it.");
  return api;
}
